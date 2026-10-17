
const express = require("express");
const cors = require("cors");
const { PrismaClient } = require("@prisma/client");
const { randomBytes } = require("crypto");

const app = express();
const prisma = new PrismaClient();

app.use(cors());
app.use(express.json());

// -------------------- Helpers --------------------

function parseCents(value) {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    String(value).trim() === ""
  ) {
    return null;
  }

  const amount = Number(value);

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  // Accept currency amounts with no more than two decimal places.
  if (!/^\d+(\.\d{1,2})?$/.test(String(value).trim())) {
    return null;
  }

  return Math.round(amount * 100);
}

function formatAmount(cents) {
  return Number((cents / 100).toFixed(2));
}

function toCents(value) {
  return Math.round(Number(value) * 100);
}

function errorResponse(res, error, message) {
  console.error(message, error);
  return res.status(500).json({ error: message });
}

// -------------------- Test API --------------------

app.get("/", (req, res) => {
  res.json({ message: "Roomie API is running!" });
});

// -------------------- Create Apartment --------------------

app.post("/api/apartments", async (req, res) => {
  try {
    const { apartmentName, memberName } = req.body;

    if (
      typeof apartmentName !== "string" ||
      !apartmentName.trim() ||
      typeof memberName !== "string" ||
      !memberName.trim()
    ) {
      return res.status(400).json({
        error: "Apartment name and your name are required.",
      });
    }

    let code;
    let exists = true;

    while (exists) {
      code = randomBytes(4).toString("hex").toUpperCase();

      exists = Boolean(
        await prisma.apartment.findUnique({ where: { code } })
      );
    }

    const apartment = await prisma.apartment.create({
      data: {
        name: apartmentName.trim(),
        code,
        members: {
          create: { name: memberName.trim() },
        },
      },
      include: { members: true },
    });

    res.status(201).json({
      message: "Apartment created successfully!",
      apartment,
    });
  } catch (error) {
    return errorResponse(res, error, "Could not create apartment.");
  }
});

// -------------------- Join Apartment --------------------

app.post("/api/apartments/join", async (req, res) => {
  try {
    const { code, memberName } = req.body;

    if (
      typeof code !== "string" ||
      !code.trim() ||
      typeof memberName !== "string" ||
      !memberName.trim()
    ) {
      return res.status(400).json({
        error: "Apartment code and your name are required.",
      });
    }

    const apartment = await prisma.apartment.findUnique({
      where: { code: code.trim().toUpperCase() },
    });

    if (!apartment) {
      return res.status(404).json({
        error: "Apartment not found. Check the joining code.",
      });
    }

    const existingMember = await prisma.member.findFirst({
      where: {
        apartmentId: apartment.id,
        name: {
          equals: memberName.trim(),
          mode: "insensitive",
        },
      },
    });

    if (existingMember) {
      return res.status(409).json({
        error: "Username already exists. Please log in instead.",
      });
    }

    const member = await prisma.member.create({
      data: {
        name: memberName.trim(),
        apartmentId: apartment.id,
      },
    });

    res.status(201).json({
      message: "You joined the apartment successfully!",
      apartment: {
        id: apartment.id,
        name: apartment.name,
        code: apartment.code,
      },
      member,
    });
  } catch (error) {
    return errorResponse(res, error, "Could not join apartment.");
  }
});

// -------------------- Get Money Dashboard --------------------

app.get("/api/apartments/:code/money", async (req, res) => {
  try {
    const code = req.params.code.trim().toUpperCase();

    const apartment = await prisma.apartment.findUnique({
      where: { code },
      include: {
        members: {
          orderBy: { joinedAt: "asc" },
        },
        expenses: {
          orderBy: { createdAt: "desc" },
          include: {
            paidBy: true,
            shares: {
              include: { member: true },
            },
            contributionRequest: {
              include: {
                createdBy: true,
                contributions: {
                  include: { member: true },
                  orderBy: { createdAt: "asc" },
                },
              },
            },
          },
        },
        contributionRequests: {
          orderBy: { createdAt: "desc" },
          include: {
            createdBy: true,
            contributions: {
              include: { member: true },
              orderBy: { createdAt: "asc" },
            },
          },
        },
      },
    });

    if (!apartment) {
      return res.status(404).json({ error: "Apartment not found." });
    }

    const expenses = apartment.expenses.map((expense) => {
      const shares = expense.shares.map((share) => ({
        ...share,
        amount: Number(share.amount),
      }));

      let contributionRequest = null;

      if (expense.contributionRequest) {
        const request = expense.contributionRequest;
        const contributedCents = request.contributions.reduce(
          (sum, item) => sum + toCents(item.amount),
          0
        );
        const targetCents = toCents(request.targetAmount);

        contributionRequest = {
          ...request,
          targetAmount: formatAmount(targetCents),
          contributedAmount: formatAmount(contributedCents),
          remainingAmount: formatAmount(
            Math.max(0, targetCents - contributedCents)
          ),
          contributions: request.contributions.map((item) => ({
            ...item,
            amount: Number(item.amount),
          })),
        };
      }

      return {
        ...expense,
        amount: Number(expense.amount),
        shares,
        contributionRequest,
      };
    });

    const contributionRequests = apartment.contributionRequests.map(
      (request) => {
        const contributedCents = request.contributions.reduce(
          (sum, item) => sum + toCents(item.amount),
          0
        );
        const targetCents = toCents(request.targetAmount);

        return {
          ...request,
          targetAmount: formatAmount(targetCents),
          contributedAmount: formatAmount(contributedCents),
          remainingAmount: formatAmount(
            Math.max(0, targetCents - contributedCents)
          ),
          contributions: request.contributions.map((item) => ({
            ...item,
            amount: Number(item.amount),
          })),
        };
      }
    );

    res.json({
      apartment: {
        id: apartment.id,
        name: apartment.name,
        code: apartment.code,
      },
      members: apartment.members,
      expenses,
      contributionRequests,
    });
  } catch (error) {
    return errorResponse(res, error, "Could not load Money dashboard.");
  }
});

// -------------------- Add Expense --------------------

app.post("/api/apartments/:code/expenses", async (req, res) => {
  try {
    const code = req.params.code.trim().toUpperCase();
    const { title, amount, paidById, splitType = "EQUAL", customShares } =
      req.body;

    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "Expense title is required." });
    }

    const totalCents = parseCents(amount);

    if (totalCents === null) {
      return res.status(400).json({
        error: "Enter a valid positive amount with up to two decimal places.",
      });
    }

    if (!["EQUAL", "CUSTOM"].includes(splitType)) {
      return res.status(400).json({
        error: "Split type must be EQUAL or CUSTOM.",
      });
    }

    const apartment = await prisma.apartment.findUnique({
      where: { code },
      include: { members: true },
    });

    if (!apartment) {
      return res.status(404).json({ error: "Apartment not found." });
    }

    const payer = apartment.members.find((member) => member.id === paidById);

    if (!payer) {
      return res.status(400).json({
        error: "The person who paid must belong to this apartment.",
      });
    }

    let shares = [];

    if (splitType === "EQUAL") {
      const members = apartment.members;

      if (members.length === 0) {
        return res.status(400).json({
          error: "Add roommates before splitting an expense.",
        });
      }

      const baseCents = Math.floor(totalCents / members.length);
      const remainder = totalCents % members.length;

      shares = members.map((member, index) => ({
        memberId: member.id,
        amount: formatAmount(baseCents + (index < remainder ? 1 : 0)),
      }));
    } else {
      if (!Array.isArray(customShares) || customShares.length === 0) {
        return res.status(400).json({
          error: "Provide the custom amount for each participating roommate.",
        });
      }

      const seen = new Set();

      for (const share of customShares) {
        if (
          !share ||
          typeof share.memberId !== "string" ||
          seen.has(share.memberId)
        ) {
          return res.status(400).json({
            error: "Each roommate can appear only once in custom shares.",
          });
        }

        seen.add(share.memberId);

        // Zero is allowed for a roommate who owes nothing.
        const raw = share.amount;
        const text = String(raw ?? "").trim();

        if (
          (typeof raw !== "number" && typeof raw !== "string") ||
          !/^\d+(\.\d{1,2})?$/.test(text) ||
          !Number.isFinite(Number(raw)) ||
          Number(raw) < 0
        ) {
          return res.status(400).json({
            error: "Custom shares must be valid amounts of zero or more.",
          });
        }

        if (!apartment.members.some((member) => member.id === share.memberId)) {
          return res.status(400).json({
            error: "Every selected roommate must belong to this apartment.",
          });
        }

        shares.push({
          memberId: share.memberId,
          amount: formatAmount(Math.round(Number(raw) * 100)),
        });
      }

      const sharesCents = shares.reduce(
        (sum, share) => sum + toCents(share.amount),
        0
      );

      if (sharesCents !== totalCents) {
        return res.status(400).json({
          error: "Custom shares must add up exactly to the expense total.",
          expenseAmount: formatAmount(totalCents),
          sharesTotal: formatAmount(sharesCents),
        });
      }
    }

    const expense = await prisma.expense.create({
      data: {
        title: title.trim(),
        amount: formatAmount(totalCents),
        splitType,
        apartmentId: apartment.id,
        paidById: payer.id,
        shares: {
          create: shares,
        },
      },
      include: {
        paidBy: true,
        shares: { include: { member: true } },
      },
    });

    res.status(201).json({
      message: "Expense added successfully.",
      expense: {
        ...expense,
        amount: Number(expense.amount),
        shares: expense.shares.map((share) => ({
          ...share,
          amount: Number(share.amount),
        })),
      },
    });
  } catch (error) {
    return errorResponse(res, error, "Could not add expense.");
  }
});

// -------------------- Create Contribution Request --------------------

app.post(
  "/api/apartments/:code/contribution-requests",
  async (req, res) => {
    try {
      const code = req.params.code.trim().toUpperCase();
      const { title, targetAmount, createdById } = req.body;
      const targetCents = parseCents(targetAmount);

      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({
          error: "Contribution request title is required.",
        });
      }

      if (targetCents === null) {
        return res.status(400).json({
          error: "Enter a valid positive target amount.",
        });
      }

      const apartment = await prisma.apartment.findUnique({
        where: { code },
        include: { members: true },
      });

      if (!apartment) {
        return res.status(404).json({ error: "Apartment not found." });
      }

      const creator = apartment.members.find(
        (member) => member.id === createdById
      );

      if (!creator) {
        return res.status(400).json({
          error: "The creator must belong to this apartment.",
        });
      }

      const request = await prisma.$transaction(async (tx) => {
        const expense = await tx.expense.create({
          data: {
            title: title.trim(),
            amount: formatAmount(targetCents),
            splitType: "CUSTOM",
            apartmentId: apartment.id,
            paidById: creator.id,
          },
        });

        return tx.contributionRequest.create({
          data: {
            title: title.trim(),
            targetAmount: formatAmount(targetCents),
            apartmentId: apartment.id,
            createdById: creator.id,
            expenseId: expense.id,
          },
          include: {
            createdBy: true,
            contributions: true,
          },
        });
      });

      res.status(201).json({
        message: "Contribution request created successfully.",
        request: {
          ...request,
          targetAmount: Number(request.targetAmount),
          contributedAmount: 0,
          remainingAmount: formatAmount(targetCents),
        },
      });
    } catch (error) {
      return errorResponse(
        res,
        error,
        "Could not create contribution request."
      );
    }
  }
);

// -------------------- Add Contribution --------------------

app.post(
  "/api/apartments/:code/contribution-requests/:requestId/contributions",
  async (req, res) => {
    try {
      const code = req.params.code.trim().toUpperCase();
      const { requestId } = req.params;
      const { memberId, amount } = req.body;
      const contributionCents = parseCents(amount);

      if (contributionCents === null) {
        return res.status(400).json({
          error: "Enter a valid positive contribution amount.",
        });
      }

      const apartment = await prisma.apartment.findUnique({
        where: { code },
      });

      if (!apartment) {
        return res.status(404).json({ error: "Apartment not found." });
      }

      const member = await prisma.member.findFirst({
        where: {
          id: memberId,
          apartmentId: apartment.id,
        },
      });

      if (!member) {
        return res.status(400).json({
          error: "The contributor must belong to this apartment.",
        });
      }

      const result = await prisma.$transaction(
        async (tx) => {
          const request = await tx.contributionRequest.findFirst({
            where: {
              id: requestId,
              apartmentId: apartment.id,
            },
            include: { contributions: true },
          });

          if (!request) {
            throw new Error("CONTRIBUTION_REQUEST_NOT_FOUND");
          }

          const targetCents = toCents(request.targetAmount);
          const alreadyContributed = request.contributions.reduce(
            (sum, item) => sum + toCents(item.amount),
            0
          );
          const remainingCents = targetCents - alreadyContributed;

          if (remainingCents <= 0) {
            throw new Error("CONTRIBUTION_TARGET_REACHED");
          }

          if (contributionCents > remainingCents) {
            throw new Error("CONTRIBUTION_EXCEEDS_REMAINING");
          }

          const contribution = await tx.contribution.create({
            data: {
              requestId: request.id,
              memberId: member.id,
              amount: formatAmount(contributionCents),
            },
            include: { member: true },
          });

          const contributedCents = alreadyContributed + contributionCents;

          return {
            contribution,
            targetAmount: formatAmount(targetCents),
            contributedAmount: formatAmount(contributedCents),
            remainingAmount: formatAmount(targetCents - contributedCents),
          };
        },
        { isolationLevel: "Serializable" }
      );

      res.status(201).json({
        message: "Contribution recorded successfully.",
        ...result,
        contribution: {
          ...result.contribution,
          amount: Number(result.contribution.amount),
        },
      });
    } catch (error) {
      if (error.message === "CONTRIBUTION_REQUEST_NOT_FOUND") {
        return res.status(404).json({
          error: "Contribution request not found in this apartment.",
        });
      }

      if (error.message === "CONTRIBUTION_TARGET_REACHED") {
        return res.status(400).json({
          error: "This contribution target has already been reached.",
        });
      }

      if (error.message === "CONTRIBUTION_EXCEEDS_REMAINING") {
        return res.status(400).json({
          error: "That amount exceeds the remaining contribution target.",
        });
      }

      if (error.code === "P2034") {
        return res.status(409).json({
          error: "Another contribution was recorded at the same time. Please retry.",
        });
      }

      return errorResponse(res, error, "Could not record contribution.");
    }
  }
);

app.post("/api/apartments/login", async (req, res) => {
  try {
    const { code, memberName } = req.body;

    if (
      typeof code !== "string" ||
      !code.trim() ||
      typeof memberName !== "string" ||
      !memberName.trim()
    ) {
      return res.status(400).json({
        message: "Apartment code and username are required.",
      });
    }

    const apartment = await prisma.apartment.findUnique({
      where: {
        code: code.trim().toUpperCase(),
      },
    });

    if (!apartment) {
      return res.status(404).json({
        message: "Apartment not found. Check the apartment code.",
      });
    }

    const member = await prisma.member.findFirst({
      where: {
        apartmentId: apartment.id,
        name: {
          equals: memberName.trim(),
          mode: "insensitive",
        },
      },
    });

    if (!member) {
      return res.status(404).json({
        message: "Username not found in this apartment. Please join first.",
      });
    }

    return res.status(200).json({
      message: "Login successful!",
      apartment: {
        id: apartment.id,
        name: apartment.name,
        code: apartment.code,
      },
      member: {
        id: member.id,
        name: member.name,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({
      message: "Something went wrong while logging in.",
    });
  }
});



// -------------------- Start Server --------------------

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`Roomie API running at http://localhost:${PORT}`);
});

async function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

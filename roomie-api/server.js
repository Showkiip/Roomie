require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { PrismaClient } = require("@prisma/client");
const { randomBytes } = require("crypto");
const { GoogleGenAI } = require("@google/genai");
const multer = require("multer");

const app = express();
const prisma = new PrismaClient();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

const gemini = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

app.use(cors());
app.use(express.json());

app.post("/api/test-connection", (req, res) => {
  console.log("POST TEST REQUEST RECEIVED");
  res.json({ success: true, message: "Phone connected to Roomie API" });
});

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
        receipts: {
  orderBy: { createdAt: "desc" },
  include: {
    uploader: {
      select: { id: true, name: true },
    },
    items: {
      orderBy: { createdAt: "asc" },
      include: {
        claims: {
          include: {
            member: {
              select: { id: true, name: true },
            },
          },
        },
      },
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
    const receipts = apartment.receipts.map((receipt) => ({
  ...receipt,
  total: Number(receipt.total),
  items: receipt.items.map((item) => ({
    ...item,
    quantity: Number(item.quantity),
    unitPrice: Number(item.unitPrice),
    totalPrice: Number(item.totalPrice),
  })),
}));

    res.json({
      apartment: {
        id: apartment.id,
        name: apartment.name,
        code: apartment.code,
      },
      members: apartment.members,
      expenses,
      contributionRequests,
      receipts,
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
app.post(
  "/api/test-receipt-upload",
  (req, res, next) => {
    console.log("1. Receipt upload request reached Express");
    console.log("Content-Type:", req.headers["content-type"]);
    next();
  },
  upload.single("receipt"),
  (req, res) => {
    console.log("2. Multer finished processing the upload");

    if (!req.file) {
      console.log("No file received");
      return res.status(400).json({
        success: false,
        error: "No image file received",
      });
    }

    console.log({
      name: req.file.originalname,
      type: req.file.mimetype,
      size: req.file.size,
    });

    res.json({
      success: true,
      name: req.file.originalname,
      type: req.file.mimetype,
      size: req.file.size,
    });
  }
);

app.post("/api/receipts/read", upload.single("receipt"), async (req, res) => {
  console.log("RECEIPT REQUEST RECEIVED");
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "Gemini API key is not configured.",
      });
    }

    if (!req.file) {
  console.log("No receipt file received.");
  return res.status(400).json({
    error: "Please upload a receipt image.",
  });
}

console.log("Receipt file received:", {
  name: req.file.originalname,
  type: req.file.mimetype,
  size: req.file.size,
});

    if (!req.file.mimetype.startsWith("image/")) {
      return res.status(400).json({
        error: "The uploaded file must be an image.",
      });
    }

    const interaction = await gemini.interactions.create({
  model: "gemini-3.8-flash",

  input: [
    {
      type: "image",
      mime_type: req.file.mimetype,
      data: req.file.buffer.toString("base64"),
    },
    {
      type: "text",
      text: `
        Read this receipt carefully.
        Extract the store name, currency, purchased items,
        quantities, unit prices, item totals, and final total.

        Return the receipt data as JSON matching this structure.
        Use null when a value cannot be identified.
        Do not invent missing prices.

        {
          "store": "string or null",
          "currency": "string or null",
          "items": [
            {
              "name": "string",
              "quantity": 1,
              "unitPrice": 0,
              "totalPrice": 0
            }
          ],
          "total": 0
        }
      `,
    },
  ],

  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: {
      type: "object",
      properties: {
        store: { type: ["string", "null"] },
        currency: { type: ["string", "null"] },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              quantity: { type: "number" },
              unitPrice: { type: "number" },
              totalPrice: { type: "number" },
            },
            required: ["name", "quantity", "unitPrice", "totalPrice"],
          },
        },
        total: { type: "number" },
      },
      required: ["store", "currency", "items", "total"],
    },
  },
});

const text = interaction.output_text;

if (!text) {
  return res.status(502).json({
    error: "The AI did not return receipt data.",
  });
}

const receipt = JSON.parse(text);

console.log("Receipt data extracted:", receipt);

return res.json({
  success: true,
  receipt,
});
} catch (error) {
  console.error("Receipt reading error:", error);

  return res.status(500).json({
    error:
      error instanceof Error
        ? error.message
        : "Unknown receipt reading error.",
  });
}
});

 // -------------------- Smart Receipt: Product Claims --------------------

app.post(
  "/api/receipts/:id/items/:itemId/claim",
  async (req, res) => {
    try {
      const { apartmentCode, memberId } = req.body;

      if (!apartmentCode || !memberId) {
        return res.status(400).json({
          error: "Apartment code and member ID are required.",
        });
      }

      const receipt = await prisma.receipt.findUnique({
        where: { id: req.params.id },
        include: {
          apartment: { include: { members: true } },
        },
      });

      if (!receipt) {
        return res.status(404).json({ error: "Receipt not found." });
      }

      if (
        receipt.apartment.code !==
        String(apartmentCode).trim().toUpperCase()
      ) {
        return res.status(403).json({
          error: "This receipt belongs to another apartment.",
        });
      }

      if (receipt.status !== "OPEN") {
        return res.status(409).json({
          error: "This receipt has already been finalized.",
        });
      }

      const member = receipt.apartment.members.find(
        (m) => m.id === memberId
      );

      if (!member) {
        return res.status(403).json({
          error: "You are not a member of this apartment.",
        });
      }

      const item = await prisma.receiptItem.findFirst({
        where: {
          id: req.params.itemId,
          receiptId: receipt.id,
        },
      });

      if (!item) {
        return res.status(404).json({
          error: "Product not found on this receipt.",
        });
      }

      const claim = await prisma.receiptClaim.upsert({
        where: {
          receiptItemId_memberId: {
            receiptItemId: item.id,
            memberId: member.id,
          },
        },
        update: {},
        create: {
          receiptItemId: item.id,
          memberId: member.id,
        },
        include: {
          member: { select: { id: true, name: true } },
        },
      });

      return res.status(200).json({
        success: true,
        message: "Product claimed successfully.",
        claim,
      });
    } catch (error) {
      console.error("Claim product error:", error);
      return res.status(500).json({
        error: "Could not claim this product.",
      });
    }
  }
);

app.delete(
  "/api/receipts/:id/items/:itemId/claim",
  async (req, res) => {
    try {
      const { apartmentCode, memberId } = req.body;

      if (!apartmentCode || !memberId) {
        return res.status(400).json({
          error: "Apartment code and member ID are required.",
        });
      }

      const receipt = await prisma.receipt.findUnique({
        where: { id: req.params.id },
        include: {
          apartment: { include: { members: true } },
        },
      });

      if (!receipt) {
        return res.status(404).json({ error: "Receipt not found." });
      }

      if (
        receipt.apartment.code !==
        String(apartmentCode).trim().toUpperCase()
      ) {
        return res.status(403).json({
          error: "This receipt belongs to another apartment.",
        });
      }

      if (receipt.status !== "OPEN") {
        return res.status(409).json({
          error: "This receipt has already been finalized.",
        });
      }

      const member = receipt.apartment.members.find(
        (m) => m.id === memberId
      );

      if (!member) {
        return res.status(403).json({
          error: "You are not a member of this apartment.",
        });
      }

      const result = await prisma.receiptClaim.deleteMany({
        where: {
          receiptItemId: req.params.itemId,
          memberId: member.id,
          receiptItem: {
            receiptId: receipt.id,
          },
        },
      });

      return res.json({
        success: true,
        message: result.count
          ? "Product claim removed."
          : "You had not claimed this product.",
      });
    } catch (error) {
      console.error("Remove product claim error:", error);
      return res.status(500).json({
        error: "Could not remove this product claim.",
      });
    }
  }
);

app.post("/api/receipts", async (req, res) => {
  try {
    const { apartmentCode, uploaderId, store, currency, total, items } = req.body;

    if (
      !apartmentCode ||
      !uploaderId ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({
        error: "Apartment code, uploader, and receipt items are required.",
      });
    }

    const parsedTotal = Number(total);

    if (!Number.isFinite(parsedTotal) || parsedTotal <= 0) {
      return res.status(400).json({ error: "Invalid receipt total." });
    }

    const validItems = items.every((item) => {
      const quantity = Number(item.quantity);
      const unitPrice = Number(item.unitPrice);
      const totalPrice = Number(item.totalPrice);

      return (
        typeof item.name === "string" &&
        item.name.trim().length > 0 &&
        Number.isFinite(quantity) &&
        quantity > 0 &&
        Number.isFinite(unitPrice) &&
        unitPrice >= 0 &&
        Number.isFinite(totalPrice) &&
        totalPrice >= 0
      );
    });

    if (!validItems) {
      return res.status(400).json({ error: "Invalid receipt products." });
    }

    const apartment = await prisma.apartment.findUnique({
      where: { code: String(apartmentCode).trim().toUpperCase() },
      include: { members: true },
    });

    if (!apartment) {
      return res.status(404).json({ error: "Apartment not found." });
    }

    const uploader = apartment.members.find(
      (member) => member.id === uploaderId
    );

    if (!uploader) {
      return res.status(403).json({
        error: "Uploader is not a member of this apartment.",
      });
    }

    const receipt = await prisma.receipt.create({
      data: {
        store: typeof store === "string" ? store : null,
        currency: typeof currency === "string" ? currency : "EUR",
        total: parsedTotal.toFixed(2),
        apartmentId: apartment.id,
        uploaderId: uploader.id,
        items: {
          create: items.map((item) => ({
            name: item.name.trim(),
            quantity: Number(item.quantity).toFixed(3),
            unitPrice: Number(item.unitPrice).toFixed(2),
            totalPrice: Number(item.totalPrice).toFixed(2),
          })),
        },
      },
      include: {
        uploader: { select: { id: true, name: true } },
        items: true,
      },
    });

    return res.status(201).json({ success: true, receipt });
  } catch (error) {
    console.error("Create receipt error:", error);
    return res.status(500).json({ error: "Could not save receipt." });
  }
});

app.get("/api/receipts/:id", async (req, res) => {
  try {
    const { apartmentCode, memberId } = req.query;

    if (!apartmentCode || !memberId) {
      return res.status(400).json({
        error: "Apartment code and member ID are required.",
      });
    }

    const receipt = await prisma.receipt.findUnique({
      where: { id: req.params.id },
      include: {
        apartment: { select: { code: true, members: true } },
        uploader: { select: { id: true, name: true } },
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            claims: {
              include: {
                member: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    if (
      !receipt ||
      receipt.apartment.code !==
        String(apartmentCode).trim().toUpperCase()
    ) {
      return res.status(404).json({ error: "Receipt not found." });
    }

    const isMember = receipt.apartment.members.some(
      (member) => member.id === String(memberId)
    );

    if (!isMember) {
      return res.status(403).json({
        error: "You are not a member of this apartment.",
      });
    }

    return res.json({
      success: true,
      receipt: {
        ...receipt,
        apartment: { code: receipt.apartment.code },
      },
    });
  } catch (error) {
    console.error("Get receipt error:", error);
    return res.status(500).json({ error: "Could not load receipt." });
  }
});


app.delete("/api/receipts/:id", async (req, res) => {
  try {
    const { apartmentCode, memberId } = req.body;

    if (!apartmentCode || !memberId) {
      return res.status(400).json({
        error: "Apartment code and member ID are required.",
      });
    }

    const receipt = await prisma.receipt.findUnique({
      where: { id: req.params.id },
      include: {
        apartment: {
          select: {
            code: true,
            members: {
              select: { id: true },
            },
          },
        },
      },
    });

    if (!receipt) {
      return res.status(404).json({
        error: "Receipt not found.",
      });
    }

    if (
      receipt.apartment.code !==
      String(apartmentCode).trim().toUpperCase()
    ) {
      return res.status(403).json({
        error: "This receipt belongs to another apartment.",
      });
    }

    const isMember = receipt.apartment.members.some(
      (member) => member.id === memberId
    );

    if (!isMember) {
      return res.status(403).json({
        error: "You are not a member of this apartment.",
      });
    }

    if (receipt.uploaderId !== memberId) {
      return res.status(403).json({
        error: "Only the person who uploaded this receipt can delete it.",
      });
    }

    if (receipt.status !== "OPEN") {
      return res.status(409).json({
        error: "Only receipts with open claims can be deleted.",
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.receiptClaim.deleteMany({
        where: {
          receiptItem: {
            receiptId: receipt.id,
          },
        },
      });

      await tx.receiptItem.deleteMany({
        where: {
          receiptId: receipt.id,
        },
      });

      await tx.receipt.delete({
        where: { id: receipt.id },
      });
    });

    return res.json({
      success: true,
      message: "Receipt and its claims deleted successfully.",
    });
  } catch (error) {
    console.error("Delete receipt error:", error);

    return res.status(500).json({
      error: "Could not delete receipt.",
    });
  }
});



// ========================================
// SHARED SHOPPING LIST API
// ========================================

// Get all shopping items for an apartment
app.get("/api/apartments/:code/shopping", async (req, res) => {
  try {
    const apartment = await prisma.apartment.findUnique({
      where: { code: req.params.code.trim().toUpperCase() },
      include: {
        shoppingItems: {
          include: {
            addedBy: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!apartment) {
      return res.status(404).json({ error: "Apartment not found." });
    }

    return res.json({
      apartmentId: apartment.id,
      apartmentName: apartment.name,
      items: apartment.shoppingItems,
    });
  } catch (error) {
    console.error("Get shopping list error:", error);
    return res.status(500).json({ error: "Could not load shopping list." });
  }
});

// Add a new shopping item
app.post("/api/apartments/:code/shopping", async (req, res) => {
  try {
    const { name, quantity, memberId } = req.body;

    if (!name?.trim() || !memberId) {
      return res.status(400).json({
        error: "Product name and member ID are required.",
      });
    }

    const apartment = await prisma.apartment.findUnique({
      where: { code: req.params.code.trim().toUpperCase() },
      include: { members: { select: { id: true } } },
    });

    if (!apartment) {
      return res.status(404).json({ error: "Apartment not found." });
    }

    if (!apartment.members.some((member) => member.id === memberId)) {
      return res.status(403).json({
        error: "You are not a member of this apartment.",
      });
    }

    const item = await prisma.shoppingItem.create({
      data: {
        name: name.trim(),
        quantity: String(quantity || "1").trim(),
        apartmentId: apartment.id,
        addedById: memberId,
      },
    });

    return res.status(201).json(item);
  } catch (error) {
    console.error("Add shopping item error:", error);
    return res.status(500).json({ error: "Could not add shopping item." });
  }
});

// Update product name, quantity, or purchased status
app.patch("/api/apartments/:code/shopping/:itemId", async (req, res) => {
  try {
    const { memberId, name, quantity, isPurchased } = req.body;

    const apartment = await prisma.apartment.findUnique({
      where: { code: req.params.code.trim().toUpperCase() },
      include: { members: { select: { id: true } } },
    });

    if (!apartment) {
      return res.status(404).json({ error: "Apartment not found." });
    }

    if (!apartment.members.some((member) => member.id === memberId)) {
      return res.status(403).json({ error: "Not an apartment member." });
    }

    const existingItem = await prisma.shoppingItem.findFirst({
      where: {
        id: req.params.itemId,
        apartmentId: apartment.id,
      },
    });

    if (!existingItem) {
      return res.status(404).json({ error: "Shopping item not found." });
    }

    const updates = {};

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ error: "Invalid product name." });
      }
      updates.name = name.trim();
    }

    if (quantity !== undefined) {
      updates.quantity = String(quantity).trim();
    }

    if (isPurchased !== undefined) {
      if (typeof isPurchased !== "boolean") {
        return res.status(400).json({ error: "Invalid purchased status." });
      }

      updates.isPurchased = isPurchased;
      updates.purchasedAt = isPurchased ? new Date() : null;
      updates.matchedReceiptItemId = null;
    }

    const item = await prisma.shoppingItem.update({
      where: { id: existingItem.id },
      data: updates,
    });

    return res.json(item);
  } catch (error) {
    console.error("Update shopping item error:", error);
    return res.status(500).json({ error: "Could not update shopping item." });
  }
});

// Delete a shopping item
app.delete("/api/apartments/:code/shopping/:itemId", async (req, res) => {
  try {
    const { memberId } = req.body;

    const apartment = await prisma.apartment.findUnique({
      where: { code: req.params.code.trim().toUpperCase() },
      include: { members: { select: { id: true } } },
    });

    if (!apartment) {
      return res.status(404).json({ error: "Apartment not found." });
    }

    if (!apartment.members.some((member) => member.id === memberId)) {
      return res.status(403).json({ error: "Not an apartment member." });
    }

    const result = await prisma.shoppingItem.deleteMany({
      where: {
        id: req.params.itemId,
        apartmentId: apartment.id,
      },
    });

    if (result.count === 0) {
      return res.status(404).json({ error: "Shopping item not found." });
    }

    return res.json({ success: true, message: "Shopping item deleted." });
  } catch (error) {
    console.error("Delete shopping item error:", error);
    return res.status(500).json({ error: "Could not delete shopping item." });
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

import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApartment } from '../../context/ApartmentContext';

const API_URL = "http://10.134.15.165:3000";

type Currency = 'EUR' | 'CZK';

function normalizeCurrency(value: unknown): Currency | null {
  const raw = String(value ?? '').trim().toUpperCase();
  if (['EUR', '€', 'EURO', 'EUROS'].includes(raw)) return 'EUR';
  if (['CZK', 'KČ', 'KČ.', 'KC', 'CZ', 'CZECH KORUNA'].includes(raw)) return 'CZK';
  return null;
}

function formatMoney(amount: number | string, currency: Currency) {
  const value = Number(amount);
  return currency === 'EUR' ? `€${value.toFixed(2)}` : `${value.toFixed(2)} Kč`;
}

type Member = {
  id: string;
  name: string;
};

type Share = {
  id: string;
  memberId: string;
  amount: number;
  member: Member;
};

type Contribution = {
  id: string;
  memberId: string;
  amount: number;
  member: Member;
};

type ContributionRequest = {
  currency?: string;
  id: string;
  title: string;
  targetAmount: number;
  contributedAmount: number;
  remainingAmount: number;
  createdBy: Member;
  contributions: Contribution[];
};

type Expense = {
  currency?: string;
  id: string;
  title: string;
  amount: number;
  splitType: 'EQUAL' | 'CUSTOM';
  paidBy: Member;
  shares: Share[];
  createdAt: string;
};

type ReceiptClaim = {
  id: string;
  memberId: string;
  member: Member;
};

type ReceiptItem = {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  claims: ReceiptClaim[];
};

type Receipt = {
  id: string;
  store: string | null;
  currency: string;
  total: number;
  status: string;
  createdAt: string;
  uploader: Member;
  items: ReceiptItem[];
};

type MoneyData = {
  apartment: {
    id: string;
    name: string;
    code: string;
  };
  members: Member[];
  expenses: Expense[];
  contributionRequests: ContributionRequest[];
  receipts: Receipt[];
};

type SplitType = 'EQUAL' | 'CUSTOM';

export default function MoneyScreen() {
  const router = useRouter();
  async function leaveApartment(action: 'logout' | 'switch') {
  const title = action === 'logout' ? 'Log Out' : 'Switch Apartment';
  const message =
    action === 'logout'
      ? 'Do you want to log out of Roomie?'
      : 'Switch apartments? You can log in or join another apartment.';

  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: action === 'logout' ? 'Log Out' : 'Switch',
      style: 'destructive',
      onPress: async () => {
        try {
          await logout();
          router.replace('/');
        } catch {
          Alert.alert('Error', 'Could not clear your saved session.');
        }
      },
    },
  ]);
}
  
const {
  session,
  loading: sessionLoading,
  logout,
} = useApartment();

const code = session?.code ?? '';
const apartmentName = session?.apartmentName ?? '';
const memberId = session?.memberId ?? '';
const memberName = session?.memberName ?? '';

  

  const [data, setData] = useState<MoneyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>('EUR');

  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [showContributionForm, setShowContributionForm] = useState(false);

  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [paidById, setPaidById] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('EQUAL');
  const [customShares, setCustomShares] = useState<Record<string, string>>(
    {},
  );

  const [requestTitle, setRequestTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [contributionInputs, setContributionInputs] = useState<
    Record<string, string>
  >({});

  const [activeTab, setActiveTab] = useState<'expenses' | 'contributions'>(
    'expenses',
  );

  
const loadMoney = useCallback(async (showSpinner = true) => {
  // Wait until the apartment session is available
  if (!code || !memberId) {
    setLoading(false);
    setRefreshing(false);
    return;
  }

  if (showSpinner) setLoading(true);

  try {
    const response = await fetch(
      `${API_URL}/api/apartments/${encodeURIComponent(code)}/money`,
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Could not load apartment finances.');
    }

    setData(result);

    if (result.members?.length && !paidById) {
      setPaidById(memberId || result.members[0].id);
    }
  } catch (error) {
    Alert.alert(
      'Could not load Money',
      error instanceof Error
        ? error.message
        : 'Check your connection and try again.',
    );
  } finally {
    setLoading(false);
    setRefreshing(false);
  }
}, [code, memberId, paidById]);


  useFocusEffect(
  useCallback(() => {
    if (!sessionLoading && code && memberId) {
      loadMoney();
    }
  }, [sessionLoading, code, memberId, loadMoney])
);

  function updateCustomShare(id: string, value: string) {
    setCustomShares((previous) => ({ ...previous, [id]: value }));
  }

  async function submitExpense() {
    if (!data) return;

    if (!expenseTitle.trim() || !expenseAmount.trim() || !paidById) {
      Alert.alert('Missing information', 'Enter a title, amount and payer.');
      return;
    }

    const amount = Number(expenseAmount.replace(',', '.'));

    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid amount greater than zero.');
      return;
    }

    let shares: { memberId: string; amount: number }[] | undefined;

    if (splitType === 'CUSTOM') {
      shares = data.members.map((member) => ({
        memberId: member.id,
        amount: Number((customShares[member.id] || '0').replace(',', '.')),
      }));

      if (
        shares.some(
          (share) => !Number.isFinite(share.amount) || share.amount < 0,
        )
      ) {
        Alert.alert('Invalid shares', 'Enter a valid amount for each roommate.');
        return;
      }

      const sharesTotal = shares.reduce((sum, share) => sum + share.amount, 0);

      if (Math.round(sharesTotal * 100) !== Math.round(amount * 100)) {
        Alert.alert(
          'Amounts do not match',
          `The roommate shares total ${formatMoney(sharesTotal, selectedCurrency)}, but the expense is ${formatMoney(amount, selectedCurrency)}.`,
        );
        return;
      }
    }

    setSaving(true);

    try {
      const response = await fetch(
        `${API_URL}/api/apartments/${encodeURIComponent(code)}/expenses`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: expenseTitle.trim(),
            amount,
            paidById,
            currency: selectedCurrency,
            splitType,
            ...(splitType === 'CUSTOM' ? { customShares: shares } : {}),
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Could not add expense.');
      }

      setExpenseTitle('');
      setExpenseAmount('');
      setCustomShares({});
      setSplitType('EQUAL');
      setShowExpenseForm(false);

      await loadMoney(false);
      Alert.alert('Expense added', 'Your expense was saved successfully.');
    } catch (error) {
      Alert.alert(
        'Could not add expense',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  
async function deleteReceipt(receiptId: string) {
  Alert.alert(
    'Delete receipt?',
    'This will permanently delete the receipt, its products, and all roommate claims. This cannot be undone.',
    [
      {
        text: 'Cancel',
        style: 'cancel',
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setSaving(true);

          try {
            const response = await fetch(
              `${API_URL}/api/receipts/${encodeURIComponent(receiptId)}`,
              {
                method: 'DELETE',
                headers: {
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  apartmentCode: code,
                  memberId,
                }),
              },
            );

            const result = await response.json();

            if (!response.ok) {
              throw new Error(
                result.error || 'Could not delete receipt.',
              );
            }

            await loadMoney(false);

            Alert.alert(
              'Receipt deleted',
              'The receipt and its claims have been removed.',
            );
          } catch (error) {
            Alert.alert(
              'Could not delete receipt',
              error instanceof Error
                ? error.message
                : 'Please try again.',
            );
          } finally {
            setSaving(false);
          }
        },
      },
    ],
  );
}


  async function submitContributionRequest() {
    if (!requestTitle.trim() || !targetAmount.trim()) {
      Alert.alert('Missing information', 'Enter a title and target amount.');
      return;
    }

    const amount = Number(targetAmount.replace(',', '.'));

    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid target amount.');
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `${API_URL}/api/apartments/${encodeURIComponent(code)}/contribution-requests`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: requestTitle.trim(),
            targetAmount: amount,
            createdById: memberId,
            currency: selectedCurrency,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Could not create contribution request.');
      }

      setRequestTitle('');
      setTargetAmount('');
      setShowContributionForm(false);

      await loadMoney(false);
      Alert.alert('Request created', 'Your contribution target is ready.');
    } catch (error) {
      Alert.alert(
        'Could not create request',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function submitContribution(requestId: string) {
    const amountText = contributionInputs[requestId]?.trim();

    if (!amountText) {
      Alert.alert('Enter amount', 'Enter how much you want to contribute.');
      return;
    }

    const amount = Number(amountText.replace(',', '.'));

    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid positive amount.');
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `${API_URL}/api/apartments/${encodeURIComponent(code)}/contribution-requests/${encodeURIComponent(requestId)}/contributions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId, amount }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Could not record contribution.');
      }

      setContributionInputs((previous) => ({
        ...previous,
        [requestId]: '',
      }));

      await loadMoney(false);
      Alert.alert('Contribution saved', 'Your contribution was recorded.');
    } catch (error) {
      Alert.alert(
        'Could not record contribution',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  // Only expenses are included in spending totals. A finalized receipt
  // already creates an expense, so adding receipt totals would double-count it.
  const visibleExpenses = (data?.expenses ?? []).filter(
    (expense) =>
      normalizeCurrency(expense.currency ?? 'EUR') === selectedCurrency &&
      expense.shares.length > 0,
  );
  const visibleReceipts = (data?.receipts ?? []).filter(
    (receipt) => normalizeCurrency(receipt.currency) === selectedCurrency,
  );
  const visibleRequests = (data?.contributionRequests ?? []).filter(
    (request) => normalizeCurrency(request.currency ?? 'EUR') === selectedCurrency,
  );

  const totalExpenses = visibleExpenses.reduce(
    (sum, expense) => sum + Number(expense.amount),
    0,
  );
  const myExpenses = visibleExpenses.reduce((sum, expense) => {
    const myShare = expense.shares
      .filter((share) => share.memberId === memberId)
      .reduce((shareSum, share) => shareSum + Number(share.amount), 0);
    return sum + myShare;
  }, 0);
  const totalRemaining = visibleRequests.reduce(
    (sum, request) => sum + Number(request.remainingAmount),
    0,
  );

  if (loading && !data) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={styles.muted}>Loading your apartment finances...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadMoney(false);
            }}
            tintColor="#4F46E5"
          />
        }
      >
        
<View style={styles.topBar}>
  <Text style={styles.topLabel}>ROOMIE</Text>

  <View style={styles.accountActions}>
   <Pressable
  style={styles.accountButton}
  onPress={() => {
    router.push('/(tabs)/receipt' as never);
  }}
>
  <Text style={styles.accountButtonText}>📷 Receipt</Text>
</Pressable>
    <Pressable
      onPress={() => leaveApartment('switch')}
      style={styles.accountButton}
    >
      <Text style={styles.accountButtonText}>Switch Apartment</Text>
    </Pressable>

    <Pressable
      onPress={() => leaveApartment('logout')}
      style={styles.accountButton}
    >
      <Text style={styles.logoutButtonText}>Log Out</Text>
    </Pressable>
  </View>
</View>


        <Text style={styles.heading}>Money</Text>
        <Text style={styles.subtitle}>
          {data?.apartment.name || apartmentName || 'Your apartment'} · Hi, {memberName || 'roommate'}
        </Text>

        
 <View style={styles.currencySwitcher}>
   {(['EUR', 'CZK'] as Currency[]).map((currency) => (
     <Pressable
       key={currency}
       onPress={() => setSelectedCurrency(currency)}
       style={[styles.currencyOption, selectedCurrency === currency && styles.currencyOptionActive]}
     >
       <Text style={[styles.currencyOptionText, selectedCurrency === currency && styles.currencyOptionTextActive]}>
         {currency === 'EUR' ? '€ EUR' : 'Kč CZK'}
       </Text>
     </Pressable>
   ))}
 </View>
 <View style={styles.summaryCard}>
  <Text style={styles.summaryLabel}>
    Total apartment expenses
  </Text>
  <Text style={styles.summaryAmount}>
    {formatMoney(totalExpenses, selectedCurrency)}
  </Text>

  <View style={styles.summaryDivider} />

  <Text style={styles.summaryLabel}>Your expenses</Text>
  <Text style={styles.summaryAmount}>
    {formatMoney(myExpenses, selectedCurrency)}
  </Text>

  <View style={styles.summaryDivider} />

  <View style={styles.summaryBottom}>
    <View>
      <Text style={styles.smallSummaryLabel}>Roommates</Text>
      <Text style={styles.smallSummaryValue}>
        {data?.members.length ?? 0}
      </Text>
    </View>

    <View>
      <Text style={styles.smallSummaryLabel}>
        Contribution target left
      </Text>
      <Text style={styles.smallSummaryValue}>
        {formatMoney(totalRemaining, selectedCurrency)}
      </Text>
    </View>
  </View>
</View>
        <View style={styles.tabs}>
          <Pressable
            style={[styles.tab, activeTab === 'expenses' && styles.activeTab]}
            onPress={() => setActiveTab('expenses')}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === 'expenses' && styles.activeTabText,
              ]}
            >
              Expenses
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.tab,
              activeTab === 'contributions' && styles.activeTab,
            ]}
            onPress={() => setActiveTab('contributions')}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === 'contributions' && styles.activeTabText,
              ]}
            >
              Contributions
            </Text>
          </Pressable>
        </View>

        {activeTab === 'expenses' ? (
          <>
            <Pressable
              style={styles.primaryButton}
              onPress={() => setShowExpenseForm((value) => !value)}
            >
              <Text style={styles.primaryButtonText}>
                {showExpenseForm ? 'Cancel' : '+ Add expense'}
              </Text>
            </Pressable>

            {showExpenseForm && (
              <View style={styles.formCard}>
                <Text style={styles.sectionHeading}>New expense · {selectedCurrency}</Text>

                <Text style={styles.inputLabel}>EXPENSE NAME</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Groceries"
                  placeholderTextColor="#9298A6"
                  value={expenseTitle}
                  onChangeText={setExpenseTitle}
                />

                <Text style={styles.inputLabel}>TOTAL AMOUNT ({selectedCurrency})</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0.00"
                  placeholderTextColor="#9298A6"
                  value={expenseAmount}
                  onChangeText={setExpenseAmount}
                  keyboardType="decimal-pad"
                />

                <Text style={styles.inputLabel}>WHO PAID?</Text>
                <View style={styles.choiceList}>
                  {(data?.members ?? []).map((member) => (
                    <Pressable
                      key={member.id}
                      style={[
                        styles.choice,
                        paidById === member.id && styles.choiceSelected,
                      ]}
                      onPress={() => setPaidById(member.id)}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          paidById === member.id && styles.choiceTextSelected,
                        ]}
                      >
                        {member.name}
                        {member.id === memberId ? ' (You)' : ''}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.inputLabel}>HOW TO SPLIT?</Text>
                <View style={styles.choiceRow}>
                  <Pressable
                    style={[
                      styles.choice,
                      styles.splitChoice,
                      splitType === 'EQUAL' && styles.choiceSelected,
                    ]}
                    onPress={() => setSplitType('EQUAL')}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        splitType === 'EQUAL' && styles.choiceTextSelected,
                      ]}
                    >
                      Equally
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[
                      styles.choice,
                      styles.splitChoice,
                      splitType === 'CUSTOM' && styles.choiceSelected,
                    ]}
                    onPress={() => setSplitType('CUSTOM')}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        splitType === 'CUSTOM' && styles.choiceTextSelected,
                      ]}
                    >
                      Custom amounts
                    </Text>
                  </Pressable>
                </View>

                {splitType === 'EQUAL' ? (
                  <Text style={styles.helper}>
                    The amount will be divided between all apartment members.
                    Any extra cents are allocated fairly.
                  </Text>
                ) : (
                  <>
                    <Text style={styles.helper}>
                      Enter each roommate's share. Use 0 for anyone who owes
                      nothing. All amounts must add up to the total.
                    </Text>
                    {(data?.members ?? []).map((member) => (
                      <View key={member.id} style={styles.shareRow}>
                        <Text style={styles.shareName}>
                          {member.name}
                        </Text>
                        <TextInput
                          style={styles.shareInput}
                          placeholder="0.00"
                          placeholderTextColor="#9298A6"
                          value={customShares[member.id] ?? ''}
                          onChangeText={(value) =>
                            updateCustomShare(member.id, value)
                          }
                          keyboardType="decimal-pad"
                        />
                      </View>
                    ))}
                  </>
                )}

                <Pressable
                  style={[styles.primaryButton, saving && styles.disabled]}
                  disabled={saving}
                  onPress={submitExpense}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryButtonText}>Save expense</Text>
                  )}
                </Pressable>
              </View>
            )}
            <Text style={styles.sectionHeading}>Smart Receipt Claims</Text>
            {(data?.receipts ?? []).some((receipt) => !normalizeCurrency(receipt.currency)) && (
              <Text style={styles.helper}>
                Some older receipts have an unrecognized currency and are hidden until corrected.
              </Text>
            )}

{visibleReceipts.length ? (
  visibleReceipts.map((receipt) => (
    <View key={receipt.id} style={styles.listCard}>
      <View style={styles.expenseHeader}>
        <View style={styles.flex}>
          <Text style={styles.expenseTitle}>
            🧾 {receipt.store || 'Receipt'}
          </Text>
          <Text style={styles.muted}>
            Uploaded by {receipt.uploader?.name || 'Roommate'}
          </Text>
          <Text style={styles.muted}>
            {receipt.createdAt
              ? new Date(receipt.createdAt).toLocaleDateString()
              : ''}
          </Text>
        </View>

        <Text style={styles.expenseAmount}>
          {formatMoney(receipt.total, selectedCurrency)}
        </Text>
      </View>

      <View style={styles.badge}>
        <Text style={styles.badgeText}>
          {receipt.status === 'OPEN' ? 'Claims open' : 'Finalized'}
        </Text>
      </View>

      {receipt.items.map((item) => {
        const claimedAmount =
          item.claims.length > 0
            ? Number(item.totalPrice) / item.claims.length
            : 0;

        return (
          <View key={item.id} style={styles.receiptItem}>
            <View style={styles.expenseHeader}>
              <View style={styles.flex}>
                <Text style={styles.shareName}>{item.name}</Text>
                <Text style={styles.muted}>
                  Qty: {Number(item.quantity)}
                  {' · '}
                  {formatMoney(item.totalPrice, selectedCurrency)}
                </Text>
              </View>

              {item.claims.length > 0 && (
                <Text style={styles.shareResultAmount}>
                  {formatMoney(claimedAmount, selectedCurrency)} each
                </Text>
              )}
            </View>

            {item.claims.length > 0 ? (
              <View style={styles.claimedPeople}>
                <Text style={styles.muted}>Claimed by:</Text>
                {item.claims.map((claim) => (
                  <Text key={claim.id} style={styles.claimedPerson}>
                    ✓ {claim.member?.name || 'Roommate'}
                    {claim.memberId === memberId ? ' (You)' : ''}
                  </Text>
                ))}
              </View>
            ) : (
              <Text style={styles.unclaimedText}>Not claimed yet</Text>
            )}
          </View>
        );
      })}

      
<Pressable
  style={styles.secondaryButton}
  onPress={() => router.push(`/receipt/${receipt.id}` as never)}
>
  <Text style={styles.secondaryButtonText}>
    {receipt.status === 'OPEN' ? 'View receipt and edit claims' : 'View finalized receipt'}
  </Text>
</Pressable>

{receipt.uploader?.id === memberId && receipt.status === 'OPEN' && (
  <Pressable
    style={styles.deleteReceiptButton}
    disabled={saving}
    onPress={() => deleteReceipt(receipt.id)}
  >
    <Text style={styles.deleteReceiptButtonText}>
      🗑 Delete receipt
    </Text>
  </Pressable>
)}

    </View>
  ))
) : (
  <View style={styles.emptyCard}>
    <Text style={styles.emptyTitle}>No saved receipts yet</Text>
    <Text style={styles.muted}>
      Scan and save a receipt to see its products and roommate claims here.
    </Text>
  </View>
)}
            

            
<Text style={styles.sectionHeading}>Previous expenses</Text>

{/* Regular expenses */}
{visibleExpenses.map((expense) => (
  <View key={`expense-${expense.id}`} style={styles.listCard}>
    <View style={styles.expenseHeader}>
      <View style={styles.flex}>
        <Text style={styles.expenseTitle}>{expense.title}</Text>
        <Text style={styles.muted}>
          Paid by {expense.paidBy?.name || 'Unknown'}
        </Text>
        <Text style={styles.muted}>
          {expense.createdAt
            ? new Date(expense.createdAt).toLocaleDateString()
            : ''}
        </Text>
      </View>

      <Text style={styles.expenseAmount}>
        {formatMoney(expense.amount, selectedCurrency)}
      </Text>
    </View>

    <View style={styles.badge}>
      <Text style={styles.badgeText}>
        {expense.splitType === 'EQUAL'
          ? 'Equal split'
          : 'Custom split'}
      </Text>
    </View>

    {expense.shares.map((share) => (
      <View key={share.id} style={styles.shareResultRow}>
        <Text style={styles.shareResultName}>
          {share.member?.name || 'Roommate'}
        </Text>
        <Text style={styles.shareResultAmount}>
          {formatMoney(Number(share.amount), selectedCurrency)}
        </Text>
      </View>
    ))}
  </View>
))}

{/* Receipt history summaries */}
{visibleReceipts.map((receipt) => {
  const claimedItems = receipt.items.filter(
    (item) => item.claims.length > 0,
  );

  const claimantIds = new Set(
    claimedItems.flatMap((item) =>
      item.claims.map((claim) => claim.memberId),
    ),
  );

  const claimedItemCount = claimedItems.length;
  const claimantCount = claimantIds.size;

  return (
    <View
      key={`receipt-${receipt.id}`}
      style={styles.listCard}
    >
      <View style={styles.expenseHeader}>
        <View style={styles.flex}>
          <Text style={styles.expenseTitle}>
            🧾 {receipt.store || 'Receipt'}
          </Text>

          <Text style={styles.muted}>
            Uploaded by {receipt.uploader?.name || 'Roommate'}
          </Text>

          <Text style={styles.muted}>
            {receipt.createdAt
              ? new Date(receipt.createdAt).toLocaleDateString()
              : ''}
          </Text>
        </View>

        <Text style={styles.expenseAmount}>
          {formatMoney(receipt.total, selectedCurrency)}
        </Text>
      </View>

      <View style={styles.badge}>
        <Text style={styles.badgeText}>Receipt summary</Text>
      </View>

      <Text style={styles.muted}>
        {claimedItemCount} claimed{' '}
        {claimedItemCount === 1 ? 'item' : 'items'} by{' '}
        {claimantCount}{' '}
        {claimantCount === 1 ? 'roommate' : 'roommates'}
      </Text>
    </View>
  );
})}

{/* Empty state */}
{visibleExpenses.length === 0 &&
  visibleReceipts.length === 0 && (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>No expenses yet</Text>
      <Text style={styles.muted}>
        Add an expense or upload a receipt to start tracking
        apartment spending.
      </Text>
    </View>
  )}

          </>
        ) : (
          <>
            <Pressable
              style={styles.primaryButton}
              onPress={() => setShowContributionForm((value) => !value)}
            >
              <Text style={styles.primaryButtonText}>
                {showContributionForm ? 'Cancel' : '+ Create contribution target'}
              </Text>
            </Pressable>

            {showContributionForm && (
              <View style={styles.formCard}>
                <Text style={styles.sectionHeading}>New contribution target · {selectedCurrency}</Text>

                <Text style={styles.inputLabel}>WHAT IS IT FOR?</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Party food"
                  placeholderTextColor="#9298A6"
                  value={requestTitle}
                  onChangeText={setRequestTitle}
                />

                <Text style={styles.inputLabel}>TARGET AMOUNT ({selectedCurrency})</Text>
                <TextInput
                  style={styles.input}
                  placeholder="100.00"
                  placeholderTextColor="#9298A6"
                  value={targetAmount}
                  onChangeText={setTargetAmount}
                  keyboardType="decimal-pad"
                />

                <Pressable
                  style={[styles.primaryButton, saving && styles.disabled]}
                  disabled={saving}
                  onPress={submitContributionRequest}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryButtonText}>Create target</Text>
                  )}
                </Pressable>
              </View>
            )}

            <Text style={styles.sectionHeading}>Contribution targets</Text>

            {visibleRequests.length ? (
              visibleRequests.map((request) => {
                const progress =
                  request.targetAmount > 0
                    ? Math.min(
                        request.contributedAmount / request.targetAmount,
                        1,
                      )
                    : 0;

                return (
                  <View key={request.id} style={styles.listCard}>
                    <Text style={styles.expenseTitle}>{request.title}</Text>
                    <Text style={styles.muted}>
                      Started by {request.createdBy?.name || 'Roommate'}
                    </Text>

                    <View style={styles.progressLabels}>
                      <Text style={styles.progressAmount}>
                        {formatMoney(request.contributedAmount, selectedCurrency)} collected
                      </Text>
                      <Text style={styles.muted}>
                        of {formatMoney(request.targetAmount, selectedCurrency)}
                      </Text>
                    </View>

                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${progress * 100}%` },
                        ]}
                      />
                    </View>

                    <Text style={styles.remainingText}>
                      {request.remainingAmount > 0
                        ? `${formatMoney(request.remainingAmount, selectedCurrency)} remaining`
                        : 'Target reached!'}
                    </Text>

                    {request.contributions.map((contribution) => (
                      <View key={contribution.id} style={styles.shareResultRow}>
                        <Text style={styles.shareResultName}>
                          {contribution.member?.name || 'Roommate'}
                        </Text>
                        <Text style={styles.shareResultAmount}>
                          {formatMoney(contribution.amount, selectedCurrency)}
                        </Text>
                      </View>
                    ))}

                    {request.remainingAmount > 0 && (
                      <View style={styles.contributeBox}>
                        <Text style={styles.inputLabel}>YOUR CONTRIBUTION ({selectedCurrency})</Text>
                        <TextInput
                          style={styles.input}
                          placeholder="e.g. 20.00"
                          placeholderTextColor="#9298A6"
                          value={contributionInputs[request.id] ?? ''}
                          onChangeText={(value) =>
                            setContributionInputs((previous) => ({
                              ...previous,
                              [request.id]: value,
                            }))
                          }
                          keyboardType="decimal-pad"
                        />
                        <Pressable
                          style={[styles.secondaryButton, saving && styles.disabled]}
                          disabled={saving}
                          onPress={() => submitContribution(request.id)}
                        >
                          {saving ? (
                            <ActivityIndicator color="#4F46E5" />
                          ) : (
                            <Text style={styles.secondaryButtonText}>
                              Add contribution
                            </Text>
                          )}
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })
            ) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No contribution targets</Text>
                <Text style={styles.muted}>
                  Create a target for shared purchases, such as groceries or party food.
                </Text>
              </View>
            )}
          </>
        )}

        <Text style={styles.footer}>Roomie · Shared living, made easier.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F7FB',
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  backButton: {
    paddingVertical: 8,
    paddingRight: 14,
  },
  backText: {
    color: '#4F46E5',
    fontSize: 15,
    fontWeight: '700',
  },
  topLabel: {
    color: '#9298A6',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
  },
  heading: {
    fontSize: 30,
    fontWeight: '800',
    color: '#20243A',
  },
  subtitle: {
    fontSize: 14,
    color: '#737B8C',
    marginTop: 6,
    marginBottom: 20,
  },
  currencySwitcher: {
    flexDirection: 'row',
    backgroundColor: '#EAECF4',
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
  },
  currencyOption: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 11,
  },
  currencyOptionActive: {
    backgroundColor: '#FFFFFF',
    elevation: 2,
  },
  currencyOptionText: {
    color: '#737B8C',
    fontWeight: '700',
  },
  currencyOptionTextActive: {
    color: '#4F46E5',
  },
  summaryCard: {
    backgroundColor: '#4F46E5',
    borderRadius: 22,
    padding: 22,
    marginBottom: 22,
  },
  summaryLabel: {
    fontSize: 13,
    color: '#E0E1FF',
  },
  summaryAmount: {
    fontSize: 34,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 8,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: '#7772F0',
    marginVertical: 18,
  },
  summaryBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  smallSummaryLabel: {
    fontSize: 11,
    color: '#E0E1FF',
    marginBottom: 5,
  },
  smallSummaryValue: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  accountActions: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 8,
},
accountButton: {
  paddingVertical: 9,
  paddingHorizontal: 10,
  borderRadius: 10,
  backgroundColor: '#EAECF4',
},
accountButtonText: {
  color: '#4F46E5',
  fontSize: 11,
  fontWeight: '700',
},
logoutButtonText: {
  color: '#C24141',
  fontSize: 11,
  fontWeight: '700',
},


  tabs: {
    flexDirection: 'row',
    backgroundColor: '#EAECF4',
    borderRadius: 13,
    padding: 4,
    marginBottom: 18,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 10,
  },
  activeTab: {
    backgroundColor: '#FFFFFF',
    elevation: 2,
  },
  tabText: {
    color: '#737B8C',
    fontSize: 13,
    fontWeight: '700',
  },
  activeTabText: {
    color: '#4F46E5',
  },
  primaryButton: {
    backgroundColor: '#4F46E5',
    borderRadius: 13,
    paddingVertical: 15,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#DCDDFE',
    backgroundColor: '#F0F0FF',
    borderRadius: 12,
    padding: 13,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#4F46E5',
    fontWeight: '800',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E9ECF3',
    padding: 18,
    marginBottom: 22,
  },
  sectionHeading: {
    fontSize: 19,
    fontWeight: '800',
    color: '#20243A',
    marginTop: 8,
    marginBottom: 14,
  },
  inputLabel: {
    color: '#555D70',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 12,
    marginBottom: 8,
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#E1E5EF',
    borderRadius: 11,
    backgroundColor: '#FAFBFE',
    paddingHorizontal: 13,
    fontSize: 14,
    color: '#20243A',
    marginBottom: 10,
  },
  choiceList: {
    gap: 8,
    marginBottom: 8,
  },
  choiceRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  choice: {
    borderWidth: 1,
    borderColor: '#E1E5EF',
    backgroundColor: '#FAFBFE',
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  splitChoice: {
    flex: 1,
    alignItems: 'center',
  },
  choiceSelected: {
    backgroundColor: '#F0F0FF',
    borderColor: '#4F46E5',
  },
  choiceText: {
    color: '#555D70',
    fontSize: 13,
    fontWeight: '600',
  },
  choiceTextSelected: {
    color: '#4F46E5',
    fontWeight: '800',
  },
  helper: {
    color: '#737B8C',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 10,
  },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 8,
  },
  shareName: {
    flex: 1,
    color: '#20243A',
    fontSize: 13,
    fontWeight: '600',
  },
  shareInput: {
    width: 100,
    height: 42,
    borderWidth: 1,
    borderColor: '#E1E5EF',
    borderRadius: 10,
    backgroundColor: '#FAFBFE',
    textAlign: 'right',
    paddingHorizontal: 10,
    color: '#20243A',
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#E9ECF3',
    padding: 17,
    marginBottom: 13,
  },
  expenseHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  flex: {
    flex: 1,
  },
  expenseTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#20243A',
    marginBottom: 5,
  },
  expenseAmount: {
    color: '#20243A',
    fontSize: 17,
    fontWeight: '800',
  },
  muted: {
    color: '#737B8C',
    fontSize: 12,
    lineHeight: 18,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F0F0FF',
    borderRadius: 8,
    paddingVertical: 5,
    paddingHorizontal: 9,
    marginTop: 12,
    marginBottom: 10,
  },
  badgeText: {
    fontSize: 11,
    color: '#4F46E5',
    fontWeight: '700',
  },
  shareResultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
    paddingBottom: 4,
  },
  shareResultName: {
    color: '#555D70',
    fontSize: 13,
  },
  shareResultAmount: {
    color: '#20243A',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E9ECF3',
    borderRadius: 16,
    padding: 22,
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#20243A',
    marginBottom: 8,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 20,
    marginBottom: 10,
  },
  progressAmount: {
    color: '#20243A',
    fontSize: 12,
    fontWeight: '800',
  },
  progressTrack: {
    height: 9,
    borderRadius: 8,
    backgroundColor: '#E9ECF3',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 8,
    backgroundColor: '#4F46E5',
  },
  remainingText: {
    color: '#737B8C',
    fontSize: 12,
    marginTop: 9,
    marginBottom: 10,
  },
  contributeBox: {
    marginTop: 14,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#EEF0F5',
  },
  disabled: {
    opacity: 0.6,
  },
  footer: {
    textAlign: 'center',
    color: '#9298A6',
    fontSize: 12,
    marginTop: 20,
  },

  receiptItem: {
  borderTopWidth: 1,
  borderTopColor: '#EEF0F5',
  paddingTop: 12,
  paddingBottom: 10,
  marginTop: 8,
},

claimedPeople: {
  marginTop: 8,
  gap: 4,
},

claimedPerson: {
  color: '#16805D',
  fontSize: 12,
  fontWeight: '600',
  marginTop: 3,
},

unclaimedText: {
  color: '#B7791F',
  fontSize: 12,
  fontWeight: '600',
  marginTop: 8,
},


deleteReceiptButton: {
  marginTop: 10,
  padding: 13,
  borderRadius: 12,
  alignItems: 'center',
  backgroundColor: '#FEF2F2',
  borderWidth: 1,
  borderColor: '#FECACA',
},

deleteReceiptButtonText: {
  color: '#B91C1C',
  fontSize: 13,
  fontWeight: '800',
},

});

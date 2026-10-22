
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { fetch } from 'expo/fetch';
import { loadSession } from '../../session';

const API_URL = 'http://10.134.15.165:3000';

type Claim = {
  memberId: string;
  member?: {
    id: string;
    name?: string;
  };
};

type ReceiptItem = {
  id: string;
  name: string;
  quantity: number | string;
  unitPrice: number | string;
  totalPrice: number | string;
  claims: Claim[];
};

type Receipt = {
  id: string;
  store: string | null;
  currency: string;
  total: number | string;
  status: string;
  uploaderId: string;
  items: ReceiptItem[];
};

type Member = { id: string; name: string };

// Mirrors the backend's integer-cent allocation, including leftover cents.
function calculateShares(receipt: Receipt) {
  const totals = new Map<string, number>();
  let allocated = 0;
  for (const item of receipt.items) {
    const cents = Math.round(Number(item.totalPrice) * 100);
    const claimants = [...new Set(item.claims.map(c => c.memberId))];
    const participants = claimants.length ? claimants.sort() : [receipt.uploaderId];
    const base = Math.floor(cents / participants.length);
    const remainder = cents % participants.length;
    participants.forEach((id, index) => {
      totals.set(id, (totals.get(id) || 0) + base + (index < remainder ? 1 : 0));
    });
    allocated += cents;
  }
  const difference = Math.round(Number(receipt.total) * 100) - allocated;
  if (difference > 0) totals.set(receipt.uploaderId, (totals.get(receipt.uploaderId) || 0) + difference);
  return { totals, difference };
}

export default function ReceiptDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [memberId, setMemberId] = useState('');
  const [apartmentCode, setApartmentCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [paidById, setPaidById] = useState('');
  const [finalizing, setFinalizing] = useState(false);

  const loadReceipt = useCallback(async () => {
    if (!id) {
      Alert.alert('Receipt not found', 'No receipt ID was provided.');
      setLoading(false);
      return;
    }

    try {
      const session = await loadSession();

      if (!session?.code || !session.memberId) {
        Alert.alert(
          'Session not found',
          'Please return to Roomie and log in again.'
        );
        setLoading(false);
        return;
      }

      setMemberId(session.memberId);
      setApartmentCode(session.code);

      const response = await fetch(
        `${API_URL}/api/receipts/${encodeURIComponent(id)}?apartmentCode=${encodeURIComponent(session.code)}&memberId=${encodeURIComponent(session.memberId)}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Could not load this receipt.');
      }

      setReceipt(data.receipt);
      const moneyResponse = await fetch(
        `${API_URL}/api/apartments/${encodeURIComponent(session.code)}/money`
      );
      const moneyData = await moneyResponse.json();
      if (!moneyResponse.ok) {
        throw new Error(moneyData.error || 'Could not load roommates.');
      }
      const list: Member[] = moneyData.members || [];
      setMembers(list);
      // Explicit payer selection is required; do not assume uploader paid.
      setPaidById(current => list.some(m => m.id === current) ? current : '');
    } catch (error) {
      Alert.alert(
        'Could not load receipt',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadReceipt();
  }, [loadReceipt]);

  async function toggleClaim(item: ReceiptItem) {
    if (!receipt || !memberId || !apartmentCode) {
      Alert.alert('Please wait', 'Receipt details are still loading.');
      return;
    }

    if (receipt.status !== 'OPEN') {
      Alert.alert('Receipt closed', 'This receipt is no longer open for claims.');
      return;
    }

    if (busyItemId) {
      return;
    }

    const alreadyClaimed = item.claims.some(
      (claim) => claim.memberId === memberId
    );

    setBusyItemId(item.id);

    try {
      const response = await fetch(
        `${API_URL}/api/receipts/${encodeURIComponent(receipt.id)}/items/${encodeURIComponent(item.id)}/claim`,
        {
          method: alreadyClaimed ? 'DELETE' : 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            apartmentCode,
            memberId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Could not update your claim.');
      }

      await loadReceipt();
    } catch (error) {
      Alert.alert(
        'Claim failed',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setBusyItemId(null);
    }
  }

  async function finalizeReceipt() {
    if (!receipt || !apartmentCode || !memberId || !paidById || finalizing || busyItemId) return;
    if (receipt.status !== 'OPEN') return;
    const { difference } = calculateShares(receipt);
    if (difference < 0) {
      Alert.alert('Check receipt', 'Product totals exceed the receipt total. Please correct the receipt before finalizing.');
      return;
    }
    const payer = members.find(m => m.id === paidById);
    if (!payer) return;
    Alert.alert(
      'Finalize receipt?',
      `Paid by: ${payer.name}\nTotal: ${Number(receipt.total).toFixed(2)} ${receipt.currency}\n\nThis will create an expense and close product claims.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Finalize', onPress: async () => {
          setFinalizing(true);
          try {
            const response = await fetch(
              `${API_URL}/api/receipts/${encodeURIComponent(receipt.id)}/finalize`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ apartmentCode, memberId, paidById }),
              }
            );
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Could not finalize receipt.');
            await loadReceipt();
            Alert.alert('Receipt finalized', 'Expense created successfully. You can view it in Money.');
          } catch (error) {
            Alert.alert('Finalization failed', error instanceof Error ? error.message : 'Please try again.');
          } finally {
            setFinalizing(false);
          }
        } },
      ]
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#5146E5" />
          <Text style={styles.muted}>Loading receipt...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!receipt) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <Text style={styles.heading}>Receipt unavailable</Text>
          <Pressable style={styles.button} onPress={() => router.back()}>
            <Text style={styles.buttonText}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const currency = receipt.currency || 'EUR';

  const { totals: previewShares, difference } = calculateShares(receipt);
  const myTotal = (previewShares.get(memberId) || 0) / 100;
  const canFinalize = receipt.status === 'OPEN' && receipt.uploaderId === memberId;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>‹ Back</Text>
        </Pressable>

        <Text style={styles.heading}>
          {receipt.store || 'Saved Receipt'}
        </Text>

        <Text style={styles.muted}>
          Select the products you used. You can share a product with other
          roommates by claiming it too.
        </Text>

        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>Full receipt total</Text>
          <Text style={styles.summaryAmount}>
            {Number(receipt.total).toFixed(2)} {currency}
          </Text>
          <Text style={styles.summaryLabel}>Your estimated final share</Text>
          <Text style={styles.myAmount}>
            {myTotal.toFixed(2)} {currency}
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Products</Text>

        {receipt.items.map((item) => {
          const claimedByMe = item.claims.some(
            (claim) => claim.memberId === memberId
          );

          const claimCount = item.claims.length;
          const itemTotal = Number(item.totalPrice);
          const eachShare =
            claimCount > 0
              ? Math.round((itemTotal / claimCount) * 100) / 100
              : itemTotal;

          return (
            <View key={item.id} style={styles.productCard}>
              <Text style={styles.productName}>{item.name}</Text>

              <Text style={styles.productDetail}>
                Quantity: {Number(item.quantity)}
              </Text>

              <Text style={styles.productPrice}>
                {itemTotal.toFixed(2)} {currency}
              </Text>

              {claimCount > 0 ? (
                <>
                  <Text style={styles.productDetail}>
                    {claimCount} {claimCount === 1 ? 'person' : 'people'} claimed
                    {' · '}about {eachShare.toFixed(2)} {currency} each
                  </Text>

                  {item.claims.map((claim) => (
                    <Text key={claim.memberId} style={styles.claimName}>
                      • {claim.member?.name || 'Roommate'}
                      {claim.memberId === memberId ? ' (You)' : ''}
                    </Text>
                  ))}
                </>
              ) : (
                <Text style={styles.unclaimed}>Not claimed yet</Text>
              )}

              <Pressable
                style={[
                  styles.button,
                  claimedByMe && styles.removeButton,
                  (busyItemId !== null || receipt.status !== 'OPEN') &&
                    styles.disabledButton,
                ]}
                onPress={() => toggleClaim(item)}
                disabled={busyItemId !== null || receipt.status !== 'OPEN'}
              >
                {busyItemId === item.id ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.buttonText}>
                    {claimedByMe ? 'Remove My Claim' : 'I Want This'}
                  </Text>
                )}
              </Pressable>
            </View>
          );
        })}

        <Text style={styles.sectionTitle}>Expense preview</Text>
        <View style={styles.summary}>
          {members.filter(m => (previewShares.get(m.id) || 0) > 0).map(m => (
            <View key={m.id} style={styles.previewRow}>
              <Text style={styles.productDetail}>{m.name}{m.id === memberId ? ' (You)' : ''}</Text>
              <Text style={styles.productName}>{((previewShares.get(m.id) || 0) / 100).toFixed(2)} {currency}</Text>
            </View>
          ))}
          {difference > 0 && <Text style={styles.productDetail}>
            The { (difference / 100).toFixed(2) } {currency} difference between item totals and receipt total is assigned to the uploader.
          </Text>}
          {difference < 0 && <Text style={styles.unclaimed}>Product totals exceed receipt total. Finalization is unavailable.</Text>}
          <Text style={styles.footerNote}>Unclaimed products are assigned to the uploader. Final amounts are calculated by the server.</Text>
        </View>

        {canFinalize && (
          <View style={styles.summary}>
            <Text style={styles.sectionTitle}>Who paid?</Text>
            <Text style={styles.productDetail}>Select the roommate who paid for this receipt.</Text>
            {members.map(m => (
              <Pressable key={m.id} onPress={() => setPaidById(m.id)} style={[styles.payerOption, paidById === m.id && styles.payerSelected]} disabled={finalizing}>
                <Text style={styles.productName}>{paidById === m.id ? '◉ ' : '○ '}{m.name}</Text>
              </Pressable>
            ))}
            <Pressable
              style={[styles.button, (!paidById || finalizing || busyItemId !== null || difference < 0) && styles.disabledButton]}
              disabled={!paidById || finalizing || busyItemId !== null || difference < 0}
              onPress={() => void finalizeReceipt()}
            >
              {finalizing ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Finalize Receipt</Text>}
            </Pressable>
          </View>
        )}
        {receipt.status !== 'OPEN' && <Text style={styles.footerNote}>This receipt has been finalized. Product claims are closed.</Text>}
        {receipt.status === 'OPEN' && !canFinalize && <Text style={styles.footerNote}>Only the person who uploaded this receipt can finalize it.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F7F8FC',
  },
  container: {
    padding: 20,
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  backButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#EAECF4',
    borderRadius: 10,
    marginBottom: 20,
  },
  backText: {
    color: '#4F46E5',
    fontWeight: '700',
  },
  heading: {
    fontSize: 27,
    fontWeight: '800',
    color: '#25264A',
    marginBottom: 8,
  },
  muted: {
    color: '#77798D',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 18,
  },
  summary: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E4E6F0',
    marginBottom: 24,
  },
  summaryLabel: {
    color: '#77798D',
    fontSize: 13,
    marginBottom: 4,
  },
  summaryAmount: {
    color: '#25264A',
    fontSize: 23,
    fontWeight: '800',
    marginBottom: 16,
  },
  myAmount: {
    color: '#5146E5',
    fontSize: 21,
    fontWeight: '800',
  },
  sectionTitle: {
    color: '#25264A',
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 12,
  },
  productCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E4E6F0',
    marginBottom: 12,
  },
  productName: {
    color: '#25264A',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  productDetail: {
    color: '#77798D',
    fontSize: 13,
    lineHeight: 20,
  },
  productPrice: {
    color: '#25264A',
    fontSize: 19,
    fontWeight: '800',
    marginVertical: 8,
  },
  claimName: {
    color: '#5146E5',
    fontSize: 13,
    marginTop: 5,
  },
  unclaimed: {
    color: '#B45309',
    fontSize: 13,
    marginTop: 8,
  },
  button: {
    backgroundColor: '#5146E5',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    marginTop: 14,
  },
  removeButton: {
    backgroundColor: '#74758A',
  },
  disabledButton: {
    opacity: 0.55,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 6,
  },
  payerOption: {
    padding: 12,
    borderWidth: 1,
    borderColor: '#E4E6F0',
    borderRadius: 12,
    marginTop: 8,
  },
  payerSelected: {
    borderColor: '#5146E5',
    backgroundColor: '#F0EFFF',
  },
  footerNote: {
    color: '#77798D',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 10,
  },
});

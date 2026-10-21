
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
  items: ReceiptItem[];
};

export default function ReceiptDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [memberId, setMemberId] = useState('');
  const [apartmentCode, setApartmentCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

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

  const myTotal = receipt.items.reduce((sum, item) => {
    const myClaim = item.claims.some(
      (claim) => claim.memberId === memberId
    );

    if (!myClaim || item.claims.length === 0) {
      return sum;
    }

    return (
      sum +
      Math.round(
        (Number(item.totalPrice) / item.claims.length) * 100
      ) / 100
    );
  }, 0);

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
          <Text style={styles.summaryLabel}>Your current claimed share</Text>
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

        <Text style={styles.footerNote}>
          Unclaimed products are not assigned to anyone. The amounts shown are
          estimates rounded to cents; final expense settlement will be handled
          separately.
        </Text>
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
  footerNote: {
    color: '#77798D',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 10,
  },
});

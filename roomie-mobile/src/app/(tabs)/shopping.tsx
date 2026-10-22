
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApartment } from '../../context/ApartmentContext';

// Use the same API URL that works in your Money screen.
const API_URL = 'http://10.134.15.165:3000';


type ShoppingItem = {
  id: string;
  name: string;
  quantity: string;
  requiredQuantity: string | number | null;
  purchasedQuantity: string | number;
  isPurchased: boolean;
  addedBy: {
    id: string;
    name: string;
  };
};


function getShoppingProgress(item: ShoppingItem) {
  const required =
    item.requiredQuantity == null
      ? null
      : Number(item.requiredQuantity);

  const purchased = Number(item.purchasedQuantity ?? 0);

  if (
    required === null ||
    !Number.isFinite(required) ||
    required <= 0
  ) {
    return {
      required: null,
      purchased,
      remaining: null,
      percentage: item.isPurchased ? 100 : 0,
      status: item.isPurchased ? 'Purchased' : 'To buy',
    };
  }

  const remaining = Math.max(0, required - purchased);
  const percentage = Math.min(
    100,
    Math.max(0, (purchased / required) * 100)
  );

  const status =
    item.isPurchased || remaining === 0
      ? 'Purchased'
      : purchased > 0
        ? 'Partially purchased'
        : 'To buy';

  return {
    required,
    purchased,
    remaining,
    percentage,
    status,
  };
}

function formatQuantity(value: number) {
  return Number(value.toFixed(3)).toString();
}



export default function ShoppingScreen() {
  
const { session, loading: sessionLoading } = useApartment();

const code = session?.code ?? '';
const apartmentName = session?.apartmentName ?? '';
const memberId = session?.memberId ?? '';


  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadShopping = useCallback(async (showLoading = true) => {
    if (!code) {
  setLoading(false);
  setRefreshing(false);
  return;
}

    if (showLoading) setLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/api/apartments/${encodeURIComponent(code)}/shopping`
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Could not load shopping list.');
      }

      setItems(result.items ?? []);
    } catch (error) {
      Alert.alert(
        'Shopping list error',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [code]);

  
useFocusEffect(
  useCallback(() => {
    if (!sessionLoading && code && memberId) {
      loadShopping();
    }
  }, [sessionLoading, code, memberId, loadShopping])
);

  async function addItem() {
    if (!name.trim()) {
      Alert.alert('Missing product', 'Enter a product name.');
      return;
    }

    if (!memberId) {
      Alert.alert('Error', 'Your apartment session is missing.');
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `${API_URL}/api/apartments/${encodeURIComponent(code)}/shopping`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            quantity: quantity.trim() || '1',
            memberId,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Could not add product.');
      }

      setName('');
      setQuantity('1');
      await loadShopping(false);
    } catch (error) {
      Alert.alert(
        'Could not add product',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function togglePurchased(item: ShoppingItem) {
    try {
      const response = await fetch(
        `${API_URL}/api/apartments/${encodeURIComponent(code)}/shopping/${item.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberId,
            isPurchased: !item.isPurchased,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Could not update product.');
      }

      await loadShopping(false);
    } catch (error) {
      Alert.alert(
        'Update failed',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  }

  function confirmDelete(item: ShoppingItem) {
    Alert.alert(
      'Delete product?',
      `Remove ${item.name} from the shopping list?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await fetch(
                `${API_URL}/api/apartments/${encodeURIComponent(code)}/shopping/${item.id}`,
                {
                  method: 'DELETE',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ memberId }),
                }
              );

              const result = await response.json();

              if (!response.ok) {
                throw new Error(result.error || 'Could not delete product.');
              }

              await loadShopping(false);
            } catch (error) {
              Alert.alert(
                'Delete failed',
                error instanceof Error ? error.message : 'Please try again.'
              );
            }
          },
        },
      ]
    );
  }

  const pending = items.filter((item) => !item.isPurchased);
  const purchased = items.filter((item) => item.isPurchased);
  const sortedItems = [...pending, ...purchased];

  return (
    <SafeAreaView style={styles.container}>
      <FlatList
        data={sortedItems}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadShopping(false);
            }}
          />
        }
        ListHeaderComponent={
          <View>
            

            <Text style={styles.title}>🛒 Shopping List</Text>
            <Text style={styles.subtitle}>
              {apartmentName || 'Shared Apartment'}
            </Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Add a product</Text>

              <TextInput
                style={styles.input}
                placeholder="Product name (e.g. Milk)"
                value={name}
                onChangeText={setName}
              />

              <TextInput
                style={styles.input}
                placeholder="Quantity (e.g. 2 litres)"
                value={quantity}
                onChangeText={setQuantity}
              />

              <Pressable
                style={[styles.addButton, saving && styles.disabled]}
                onPress={addItem}
                disabled={saving}
              >
                <Text style={styles.addButtonText}>
                  {saving ? 'Adding...' : '+ Add to shopping list'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.summary}>
              <Text style={styles.summaryText}>
                To buy: {pending.length}
              </Text>
              <Text style={styles.summaryText}>
                Purchased: {purchased.length}
              </Text>
            </View>

            {loading && <ActivityIndicator size="large" />}
          </View>
        }
        
renderItem={({ item }) => {
  const progress = getShoppingProgress(item);

  return (
    <View style={styles.itemCard}>
      <Pressable
        style={styles.itemMain}
        onPress={() => togglePurchased(item)}
      >
        <Text style={styles.checkbox}>
          {item.isPurchased ? '☑' : '☐'}
        </Text>

        <View style={styles.itemDetails}>
          <Text
            style={[
              styles.itemName,
              item.isPurchased && styles.crossedOut,
            ]}
          >
            {item.name}
          </Text>

          <Text style={styles.itemMeta}>
            Requested: {item.quantity}
          </Text>

          {progress.required !== null ? (
            <>
              <Text style={styles.itemMeta}>
                Purchased: {formatQuantity(progress.purchased)} of{' '}
                {formatQuantity(progress.required)}
              </Text>

              <Text
                style={[
                  styles.itemStatus,
                  progress.status === 'Purchased'
                    ? styles.statusComplete
                    : progress.status === 'Partially purchased'
                      ? styles.statusPartial
                      : styles.statusPending,
                ]}
              >
                {progress.status === 'Purchased'
                  ? '✓ Purchased'
                  : `${formatQuantity(progress.remaining!)} remaining`}
              </Text>

              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${progress.percentage}%`,
                    },
                  ]}
                />
              </View>
            </>
          ) : (
            <Text style={styles.itemMeta}>
              {item.isPurchased
                ? 'Purchased'
                : 'Quantity tracking unavailable'}
            </Text>
          )}

          <Text style={styles.itemMeta}>
            Added by {item.addedBy?.name || 'Roommate'}
          </Text>
        </View>
      </Pressable>

      <Pressable
        onPress={() => confirmDelete(item)}
        style={styles.deleteButton}
      >
        <Text style={styles.deleteText}>Delete</Text>
      </Pressable>
    </View>
  );
}}

        ListEmptyComponent={
          !loading ? (
            <Text style={styles.emptyText}>
              Your shopping list is empty. Add your first product!
            </Text>
          ) : null
        }
        contentContainerStyle={styles.content}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FC',
  },
  content: {
    padding: 20,
    paddingBottom: 50,
  },
  back: {
    fontSize: 15,
    color: '#2563EB',
    marginBottom: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#111827',
  },
  subtitle: {
    color: '#6B7280',
    marginTop: 5,
    marginBottom: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    padding: 18,
    borderRadius: 16,
    marginBottom: 18,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    padding: 13,
    marginBottom: 12,
    fontSize: 15,
    color: '#111827',
  },
  addButton: {
    backgroundColor: '#2563EB',
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  addButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
  summary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  summaryText: {
    fontWeight: '700',
    color: '#374151',
  },
  itemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 15,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkbox: {
    fontSize: 27,
    color: '#2563EB',
    marginRight: 12,
  },
  itemDetails: {
    flex: 1,
  },
  itemName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  crossedOut: {
    textDecorationLine: 'line-through',
    color: '#9CA3AF',
  },
  itemMeta: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 5,
  },
  deleteButton: {
    padding: 8,
  },
  deleteText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyText: {
    textAlign: 'center',
    color: '#6B7280',
    marginTop: 25,
  },
  
  itemStatus: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 8,
  },

  statusPending: {
    color: '#6B7280',
  },

  statusPartial: {
    color: '#D97706',
  },

  statusComplete: {
    color: '#059669',
  },

  progressTrack: {
    height: 7,
    backgroundColor: '#E5E7EB',
    borderRadius: 10,
    marginTop: 10,
    marginBottom: 8,
    overflow: 'hidden',
  },

  progressFill: {
    height: '100%',
    backgroundColor: '#2563EB',
    borderRadius: 10,
  },

});

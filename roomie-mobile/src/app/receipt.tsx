
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { fetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { loadSession } from '../session';

type ReceiptItem = {
  name: string;
  quantity: number | null;
  unitPrice: number | null;
  totalPrice: number | null;
};

type ReceiptData = {
  store: string;
  currency: string;
  items: ReceiptItem[];
  total: number | null;
};

export default function ReceiptScreen() {
  const router = useRouter();
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [receiptCurrency, setReceiptCurrency] = useState('Unknown');
  const [saving, setSaving] = useState(false);
  const [savedReceiptId, setSavedReceiptId] = useState<string | null>(null);

  async function takePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        'Camera permission required',
        'Allow camera access to take a receipt photo.'
      );
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
      setReceipt(null);
      setSavedReceiptId(null);
    }
  }

  async function choosePhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
      setReceipt(null);
      setSavedReceiptId(null);
    }
  }


async function processReceipt() {
  if (!imageUri) {
    Alert.alert(
      'No receipt selected',
      'Take a photo or choose an image first.'
    );
    return;
  }

  setLoading(true);

  try {
    const formData = new FormData();
    const imageFile = new File(imageUri);

    formData.append('receipt', imageFile);

    console.log('1. Sending receipt image...');

    const response = await fetch(
      'http://10.134.15.165:3000/api/receipts/read',
      {
        method: 'POST',
        body: formData,
      }
    );

    console.log('2. Response status:', response.status);

    const data = await response.json();
    console.log('3. Upload response:', data);

    if (!response.ok) {
  throw new Error(data.error || 'Receipt reading failed.');
}

if (
  !data.receipt ||
  !Array.isArray(data.receipt.items)
) {
  throw new Error('The AI returned an invalid receipt response.');
}

setReceipt({
  ...data.receipt,
  store: data.receipt.store || 'Unknown',
  currency: data.receipt.currency || 'Unknown',
  total:
    typeof data.receipt.total === 'number'
      ? data.receipt.total
      : null,
  items: data.receipt.items.map((item: ReceiptItem) => ({
    name: item.name || 'Unknown item',
    quantity:
      typeof item.quantity === 'number' ? item.quantity : null,
    unitPrice:
      typeof item.unitPrice === 'number' ? item.unitPrice : null,
    totalPrice:
      typeof item.totalPrice === 'number' ? item.totalPrice : null,
  })),
});

setReceiptCurrency(data.receipt.currency || 'Unknown');

Alert.alert(
  'Receipt scanned',
  `${data.receipt.items.length} item(s) detected. Please review them below.`
);
  } catch (error) {
    console.error('Receipt upload error:', error);

    Alert.alert(
      'Upload failed',
      error instanceof Error ? error.message : String(error)
    );
  } finally {
    setLoading(false);
  }
}

async function saveReceipt() {
  if (!receipt) {
    Alert.alert('No receipt', 'Scan a receipt first.');
    return;
  }

  if (savedReceiptId) {
    Alert.alert('Already saved', 'This receipt has already been saved.');
    return;
  }

  if (
    receipt.total == null ||
    !Number.isFinite(receipt.total) ||
    receipt.total <= 0 ||
    receipt.items.length === 0
  ) {
    Alert.alert(
      'Check receipt',
      'The receipt total or product list is invalid.'
    );
    return;
  }

  const invalidItem = receipt.items.some(
    (item) =>
      !item.name.trim() ||
      item.quantity == null ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0 ||
      item.unitPrice == null ||
      !Number.isFinite(item.unitPrice) ||
      item.unitPrice < 0 ||
      item.totalPrice == null ||
      !Number.isFinite(item.totalPrice) ||
      item.totalPrice < 0
  );

  if (invalidItem) {
    Alert.alert(
      'Check products',
      'One or more products have missing or invalid prices or quantities. Please scan the receipt again.'
    );
    return;
  }

  const session = await loadSession();

  if (!session?.code || !session.memberId) {
    Alert.alert(
      'Session not found',
      'Please return to Roomie and log in to your apartment again.'
    );
    return;
  }

  setSaving(true);

  try {
    const response = await fetch(
      'http://10.134.15.165:3000/api/receipts',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          apartmentCode: session.code,
          uploaderId: session.memberId,
          store: receipt.store,
          currency: receipt.currency,
          total: receipt.total,
          items: receipt.items.map((item) => ({
            name: item.name,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            totalPrice: item.totalPrice,
          })),
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Could not save the receipt.');
    }

    const newReceiptId = data.receipt?.id;

    if (!newReceiptId) {
      throw new Error(
        'The server did not return a receipt ID. Check the database before trying again.'
      );
    }

    setSavedReceiptId(newReceiptId);

    Alert.alert(
  'Receipt saved!',
  `${receipt.store} — ${receipt.total.toFixed(2)} ${receipt.currency}\n\nYour receipt and ${receipt.items.length} products are now saved.`,
  [
    {
      text: 'View Items',
      onPress: () => {
        console.log('Opening receipt details:', newReceiptId);
        router.push({
         pathname: '/receipt/[id]',
         params: { id: String(newReceiptId) },
        });
      },
    },
    {
      text: 'Stay Here',
      style: 'cancel',
    },
  ]
);
  } catch (error) {
    console.error('Save receipt error:', error);

    Alert.alert(
      'Save failed',
      error instanceof Error ? error.message : 'Please try again.'
    );
  } finally {
    setSaving(false);
  }
}


  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backText}>‹ Back</Text>
          </Pressable>
          <Text style={styles.brand}>ROOMIE</Text>
        </View>

        <Text style={styles.title}>Smart Receipt</Text>
        <Text style={styles.subtitle}>
          Scan your receipt to split expenses and update your apartment shopping list.
        </Text>

        <View style={styles.preview}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.receiptImage} />
          ) : (
            <View style={styles.emptyPreview}>
              <Text style={styles.receiptIcon}>▤</Text>
              <Text style={styles.previewTitle}>Your receipt goes here</Text>
              <Text style={styles.previewHint}>
                Take a clear photo with the full receipt visible.
              </Text>
            </View>
          )}
        </View>
        
<Pressable
  style={styles.primaryButton}
  onPress={takePhoto}
  disabled={loading}
>
  <Text style={styles.primaryButtonText}>Take Receipt Photo</Text>
</Pressable>

<Pressable
  style={styles.secondaryButton}
  onPress={choosePhoto}
  disabled={loading}
>
  <Text style={styles.secondaryButtonText}>Choose from Gallery</Text>
</Pressable>

{imageUri && (
  <>
    <Pressable
      style={styles.secondaryButton}
      onPress={() => {
        setImageUri(null);
        setReceipt(null);
        setSavedReceiptId(null);
      }}
      disabled={loading}
    >
      <Text style={styles.secondaryButtonText}>
        Choose Another Photo
      </Text>
    </Pressable>

    <Pressable
      style={styles.processButton}
      onPress={processReceipt}
      disabled={loading}
    >
      <Text style={styles.processButtonText}>
        {loading ? 'Reading Receipt...' : 'Read Receipt with AI'}
      </Text>
    </Pressable>
  </>
)}


        {loading && (
  <View style={styles.infoCard}>
    <ActivityIndicator size="large" color="#5146E5" />
    <Text style={[styles.infoText, { textAlign: 'center', marginTop: 12 }]}>
      Gemini is reading your receipt...
    </Text>
  </View>
)}

{receipt && (
  <View style={styles.infoCard}>
    <Text style={styles.infoTitle}>Receipt Results</Text>

    <Text style={styles.infoText}>
      Store: {receipt.store || 'Unknown'}
    </Text>
    <Text style={styles.infoText}>
      Currency: {receiptCurrency}
    </Text>

    {receipt.items.map((item, index) => (
      <View
        key={`${item.name}-${index}`}
        style={{
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: '#E4E6F0',
        }}
      >
        <Text style={styles.previewTitle}>{item.name}</Text>

        <Text style={styles.infoText}>
          Quantity: {item.quantity ?? 'Unknown'}
        </Text>

        <Text style={styles.infoText}>
          Unit price:{' '}
          {item.unitPrice == null
            ? 'Unknown'
            : `${item.unitPrice.toFixed(2)} ${receiptCurrency}`}
        </Text>

        <Text style={styles.infoText}>
          Item total:{' '}
          {item.totalPrice == null
            ? 'Unknown'
            : `${item.totalPrice.toFixed(2)} ${receiptCurrency}`}
        </Text>
      </View>
    ))}

    <Text style={[styles.infoTitle, { marginTop: 16 }]}>
      Receipt total:{' '}
      {receipt.total == null
        ? 'Unknown'
        : `${receipt.total.toFixed(2)} ${receiptCurrency}`}
    </Text>

    <Text style={[styles.infoText, { marginTop: 8 }]}>
      Check the detected items and prices against your original receipt.
      Nothing has been saved to expenses yet.
    </Text>
  </View>
)}

{receipt && (
  <Pressable
    style={[
      styles.processButton,
      (saving || savedReceiptId !== null) && { opacity: 0.6 },
    ]}
    onPress={saveReceipt}
    disabled={saving || savedReceiptId !== null}
  >
    {saving ? (
      <ActivityIndicator color="#FFFFFF" />
    ) : (
      <Text style={styles.processButtonText}>
        {savedReceiptId ? 'Receipt Saved ✓' : 'Save Receipt'}
      </Text>
    )}
  </Pressable>
)}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>What happens next?</Text>
          <Text style={styles.infoText}>
            Roomie will read the products and prices, let you select who used
            each item, match purchases against your shopping list, and suggest
            future restocking reminders.
          </Text>
        </View>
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
    paddingBottom: 36,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 28,
  },
  backButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#EAECF4',
    borderRadius: 10,
  },
  backText: {
    color: '#4F46E5',
    fontWeight: '700',
  },
  brand: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 2,
    color: '#25264A',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#25264A',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    color: '#77798D',
    lineHeight: 22,
    marginBottom: 22,
  },
  preview: {
    minHeight: 250,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E4E6F0',
    overflow: 'hidden',
    marginBottom: 16,
  },
  emptyPreview: {
    flex: 1,
    minHeight: 250,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  receiptIcon: {
    fontSize: 52,
    color: '#8586A5',
    marginBottom: 12,
  },
  previewTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#25264A',
    marginBottom: 8,
  },
  previewHint: {
    fontSize: 13,
    color: '#77798D',
    textAlign: 'center',
    lineHeight: 19,
  },
  receiptImage: {
    width: '100%',
    height: 420,
    resizeMode: 'contain',
  },
  primaryButton: {
    backgroundColor: '#5146E5',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    marginBottom: 10,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: '#EAECF4',
    borderRadius: 14,
    padding: 15,
    alignItems: 'center',
    marginBottom: 10,
  },
  secondaryButtonText: {
    color: '#4F46E5',
    fontSize: 15,
    fontWeight: '700',
  },
  processButton: {
    backgroundColor: '#25264A',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 18,
  },
  processButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E4E6F0',
  },
  infoTitle: {
    color: '#25264A',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  infoText: {
    color: '#77798D',
    fontSize: 14,
    lineHeight: 21,
  },
});

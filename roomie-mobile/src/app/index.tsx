import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  createApartment,
  joinApartment,
  loginApartment,
} from '../../api';
import { useApartment } from '../context/ApartmentContext';

type ApartmentResult = {
  apartmentName: string;
  code: string;
  memberId: string;
  memberName: string;
  message: string;
};

export default function HomeScreen() {
  const router = useRouter();
  const {
    session: currentSession,
    loading: sessionLoading,
    setApartmentSession,
  } = useApartment();
  const [mode, setMode] = useState<'create' | 'join' | 'login'>('create');  
  const [apartmentName, setApartmentName] = useState('');
  const [memberName, setMemberName] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ApartmentResult | null>(null);

  
useEffect(() => {
  if (sessionLoading) return;

  if (currentSession) {
    router.replace('/(tabs)/money');
  }
}, [sessionLoading, currentSession, router]);



  async function handleSubmit() {
    if (!memberName.trim()) {
      Alert.alert('Name required', 'Please enter your name.');
      return;
    }

    if (mode === 'create' && !apartmentName.trim()) {
      Alert.alert('Apartment required', 'Please enter an apartment name.');
      return;
    }

    if ((mode === 'join' || mode === 'login') && !code.trim()) {
      Alert.alert('Code required', 'Please enter the apartment code.');
      return;
    }

    try {
  setLoading(true);

  if (mode === 'create') {
    const data = await createApartment(
      apartmentName.trim(),
      memberName.trim()
    );

    const session = {
      apartmentName: data.apartment.name,
      code: data.apartment.code,
      memberId: data.apartment.members[0].id,
      memberName: memberName.trim(),
    };

    await setApartmentSession(session);

    setResult({
      ...session,
      message: data.message,
    });
  } else if (mode === 'join') {
    const data = await joinApartment(
      code.trim(),
      memberName.trim()
    );

    const session = {
      apartmentName: data.apartment.name,
      code: data.apartment.code,
      memberId: data.member.id,
      memberName: memberName.trim(),
    };

    await setApartmentSession(session);

    setResult({
      ...session,
      message: data.message,
    });
  } else {
    const data = await loginApartment(
      code.trim(),
      memberName.trim()
    );

    const session = {
      apartmentName: data.apartment.name,
      code: data.apartment.code,
      memberId: data.member.id,
      memberName: data.member.name,
    };

    await setApartmentSession(session);

    router.replace({
      pathname: '/(tabs)/money',
      params: {
        code: session.code,
        apartmentName: session.apartmentName,
        memberId: session.memberId,
        memberName: session.memberName,
      },
    });
  }
    } catch (error) {
      Alert.alert(
        'Something went wrong',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  if (sessionLoading) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.successCard}>
        <ActivityIndicator size="large" color="#4F46E5" />
        <Text style={styles.subtitle}>Loading your apartment...</Text>
      </View>
    </SafeAreaView>
  );
}

  if (result) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.successCard}>
          <View style={styles.successIcon}>
            <Text style={styles.checkmark}>✓</Text>
          </View>

          <Text style={styles.heading}>You're in!</Text>
          <Text style={styles.subtitle}>{result.message}</Text>

          <Text style={styles.label}>YOUR APARTMENT</Text>
          <Text style={styles.apartmentName}>
            {result.apartmentName}
          </Text>

          <Text style={styles.label}>APARTMENT JOINING CODE</Text>
          <View style={styles.codeBox}>
            <Text style={styles.codeText}>{result.code}</Text>
          </View>

          <Text style={styles.helperText}>
            Share this code with your roommates so they can join your apartment.
          </Text>

          <Pressable
  style={styles.primaryButton}
  onPress={() => {
    router.push({
      pathname: '/money',
      params: {
        code: result.code,
        apartmentName: result.apartmentName,
        memberId: result.memberId,
        memberName: result.memberName,
      },
    });
  }}
>
  <Text style={styles.primaryButtonText}>
    Open Money Dashboard
  </Text>
</Pressable>

<Pressable
  style={[styles.primaryButton, { backgroundColor: '#16A34A', marginTop: 12 }]}
  onPress={() => {
    router.push({
      pathname: '/(tabs)/shopping',
      params: {
        code: result.code,
        apartmentName: result.apartmentName,
        memberId: result.memberId,
        memberName: result.memberName,
      },
    });
  }}
>
  <Text style={styles.primaryButtonText}>
    🛒 Open Shopping List
  </Text>
</Pressable>

          <Pressable
            style={styles.primaryButton}
            onPress={() => {
              setResult(null);
              setApartmentName('');
              setCode('');
            }}
          >
            <Text style={styles.primaryButtonText}>Back to Roomie</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>R</Text>
            </View>
            <Text style={styles.brand}>roomie</Text>
            <Text style={styles.tagline}>
              Shared living, made easier.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.heading}>
              Welcome to Roomie
            </Text>
            <Text style={styles.subtitle}>
              Create your apartment or join your roommates.
            </Text>

            <View style={styles.tabs}>
  <Pressable
    style={[
      styles.tab,
      mode === 'create' && styles.activeTab,
    ]}
    onPress={() => setMode('create')}
  >
    <Text
      style={[
        styles.tabText,
        mode === 'create' && styles.activeTabText,
      ]}
    >
      Create apartment
    </Text>
  </Pressable>

  <Pressable
    style={[
      styles.tab,
      mode === 'join' && styles.activeTab,
    ]}
    onPress={() => setMode('join')}
  >
    <Text
      style={[
        styles.tabText,
        mode === 'join' && styles.activeTabText,
      ]}
    >
      Join apartment
    </Text>
  </Pressable>

  <Pressable
    style={[
      styles.tab,
      mode === 'login' && styles.activeTab,
    ]}
    onPress={() => setMode('login')}
  >
    <Text
      style={[
        styles.tabText,
        mode === 'login' && styles.activeTabText,
      ]}
    >
      Log In
    </Text>
  </Pressable>
</View>

            <Text style={styles.inputLabel}>YOUR NAME</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your name"
              placeholderTextColor="#8A929E"
              value={memberName}
              onChangeText={setMemberName}
              autoCapitalize="words"
              editable={!loading}
            />

            {mode === 'create' ? (
              <>
                <Text style={styles.inputLabel}>APARTMENT NAME</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Brno Flat 4"
                  placeholderTextColor="#8A929E"
                  value={apartmentName}
                  onChangeText={setApartmentName}
                  autoCapitalize="words"
                  editable={!loading}
                />
              </>
            ) : (
              <>
                <Text style={styles.inputLabel}>JOINING CODE</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your apartment code"
                  placeholderTextColor="#8A929E"
                  value={code}
                  onChangeText={setCode}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!loading}
                />
              </>
            )}

            <Pressable
              style={[
                styles.primaryButton,
                loading && styles.disabledButton,
              ]}
              onPress={handleSubmit}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {mode === 'create'
                    ? 'Create apartment'
                    : 'Join apartment'}
                </Text>
              )}
            </Pressable>

            <Text style={styles.footerText}>
              No separate account needed. Just your name and apartment.
            </Text>
          </View>

          <Text style={styles.bottomText}>
            Roomie · Better together
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F7FB',
  },
  content: {
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
  },
  logo: {
    width: 58,
    height: 58,
    borderRadius: 19,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    fontSize: 32,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  brand: {
    fontSize: 32,
    fontWeight: '800',
    color: '#20243A',
    marginTop: 10,
  },
  tagline: {
    fontSize: 15,
    color: '#737B8C',
    marginTop: 5,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: '#E9ECF3',
  },
  heading: {
    fontSize: 25,
    fontWeight: '800',
    color: '#20243A',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    color: '#737B8C',
    textAlign: 'center',
    marginTop: 9,
    marginBottom: 22,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#F0F2F8',
    borderRadius: 12,
    padding: 4,
    marginBottom: 24,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: 9,
  },
  activeTab: {
    backgroundColor: '#FFFFFF',
    elevation: 2,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#737B8C',
  },
  activeTabText: {
    color: '#4F46E5',
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: '#555D70',
    marginBottom: 9,
  },
  input: {
    backgroundColor: '#FAFBFE',
    borderWidth: 1,
    borderColor: '#E1E5EF',
    borderRadius: 12,
    height: 52,
    paddingHorizontal: 15,
    fontSize: 15,
    color: '#20243A',
    marginBottom: 20,
  },
  primaryButton: {
    backgroundColor: '#4F46E5',
    borderRadius: 13,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  disabledButton: {
    opacity: 0.65,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  footerText: {
    fontSize: 12,
    lineHeight: 18,
    color: '#858C9B',
    textAlign: 'center',
    marginTop: 18,
  },
  bottomText: {
    fontSize: 12,
    color: '#9298A6',
    textAlign: 'center',
    marginTop: 24,
  },
  successCard: {
    margin: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'stretch',
    borderWidth: 1,
    borderColor: '#E9ECF3',
  },
  successIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#E5F8EE',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  checkmark: {
    fontSize: 32,
    fontWeight: '800',
    color: '#16834A',
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: '#737B8C',
    marginTop: 18,
    marginBottom: 8,
  },
  apartmentName: {
    fontSize: 21,
    fontWeight: '700',
    color: '#20243A',
  },
  codeBox: {
    backgroundColor: '#F0F0FF',
    borderWidth: 1,
    borderColor: '#DCDDFE',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
  },
  codeText: {
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: 4,
    color: '#4F46E5',
  },
  helperText: {
    color: '#737B8C',
    fontSize: 13,
    lineHeight: 20,
    marginTop: 14,
    marginBottom: 22,
  },
});

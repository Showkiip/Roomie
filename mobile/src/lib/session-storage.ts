import * as SecureStore from 'expo-secure-store';

const key = 'roomie.session';
export const readToken = () => SecureStore.getItemAsync(key);
export const saveToken = (token: string) => SecureStore.setItemAsync(key, token, {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
});
export const clearToken = () => SecureStore.deleteItemAsync(key);
export const readRecoveryAttempt = () => SecureStore.getItemAsync('roomie.recoveryAttempt');
export const saveRecoveryAttempt = (value: string) => SecureStore.setItemAsync('roomie.recoveryAttempt',value,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
export const clearRecoveryAttempt = () => SecureStore.deleteItemAsync('roomie.recoveryAttempt');

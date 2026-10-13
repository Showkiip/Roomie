// Browser development sessions persist per browser profile. Native builds use SecureStore.
const key = 'roomie.session';
export const readToken = async () => localStorage.getItem(key);
export const saveToken = async (token: string) => { localStorage.setItem(key, token); };
export const clearToken = async () => { localStorage.removeItem(key); };
export const readRecoveryAttempt = async () => sessionStorage.getItem('roomie.recoveryAttempt');
export const saveRecoveryAttempt = async (value: string) => {sessionStorage.setItem('roomie.recoveryAttempt',value);};
export const clearRecoveryAttempt = async () => {sessionStorage.removeItem('roomie.recoveryAttempt');};

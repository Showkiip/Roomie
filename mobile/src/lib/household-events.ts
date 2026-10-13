const listeners = new Set<() => void>();
export function householdChanged() {for(const listener of listeners)listener();}
export function subscribeHousehold(listener: () => void) {listeners.add(listener);return () => {listeners.delete(listener);};}

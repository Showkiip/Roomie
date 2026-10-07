import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../../components/icon';
import { Screen } from '../../components/ui';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { useShopping } from '../../hooks/use-shopping';
import { ShoppingItem } from '../../lib/api';

type Filter = 'pending' | 'purchased' | 'all';
const quickPicks = ['Milk', 'Bread', 'Eggs'];
const green = '#214C36';

export default function Shopping() {
  const { session } = useSession();
  const { members } = useMembers();
  const { items, loading, loaded, error, busy, refresh, add, purchase, remove } = useShopping();
  const input = useRef<TextInput>(null);
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('pending');
  const [formError, setFormError] = useState('');
  const [removing, setRemoving] = useState<string>();
  const [feedback, setFeedback] = useState('');
  const activeFilter = items.length ? filter : 'pending';
  const pending = items.filter(item => !item.purchased);
  const purchased = items.filter(item => item.purchased);
  const availablePicks = quickPicks.filter(pick => !pending.some(item => item.name.toLowerCase() === pick.toLowerCase()));
  const filtered = activeFilter === 'pending' ? pending : activeFilter === 'purchased' ? purchased : [...pending, ...purchased];
  const visible = filtered.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()));
  const memberNames = new Map(members.map(member => [member.id, member.displayName]));
  const filterTitle = activeFilter === 'pending' ? 'To buy' : activeFilter === 'purchased' ? 'Purchased' : 'All items';

  async function submit() {
    const value = name.trim();
    if (!value || value.length > 120) {
      setFormError('Enter an item name between 1 and 120 characters.');
      return;
    }
    setFormError('');
    if (await add(value)) {
      setName('');
      setQuery('');
      setFilter('pending');
      setFeedback(`${value} added to your list.`);
    }
  }

  async function toggle(item: ShoppingItem) {
    if (await purchase(item)) setFeedback(`${item.name} ${item.purchased ? 'moved to To buy' : 'marked as purchased'}.`);
  }

  async function confirmRemove(item: ShoppingItem) {
    if (await remove(item.id)) {
      setRemoving(undefined);
      setFeedback(`${item.name} removed.`);
    }
  }

  function itemRow(item: ShoppingItem) {
    const author = item.createdBy === session?.member.id ? 'you' : memberNames.get(item.createdBy) ?? 'a roommate';
    return <View key={item.id} style={s.itemWrap}>
      <View style={s.row}>
        <Pressable style={({ pressed }) => [s.item, pressed && s.pressed]} accessibilityRole="checkbox"
          accessibilityState={{ checked: item.purchased, disabled: !!busy }}
          accessibilityLabel={`Mark ${item.name} as ${item.purchased ? 'needed' : 'purchased'}`}
          disabled={!!busy} onPress={() => { void toggle(item); }}>
          <View style={[s.checkbox, item.purchased && s.checked]}>
            {busy === item.id ? <ActivityIndicator color={item.purchased ? 'white' : green} size="small" />
              : item.purchased ? <Icon name="check" size={17} color="white" /> : null}
          </View>
          <View style={s.fill}>
            <Text style={[s.itemName, item.purchased && s.purchased]}>{item.name}</Text>
            <Text style={s.itemMeta}>Added by {author}</Text>
          </View>
        </Pressable>
        <Pressable style={({ pressed }) => [s.deleteButton, pressed && s.pressed]} accessibilityRole="button"
          accessibilityLabel={`Remove ${item.name}`} disabled={!!busy} onPress={() => setRemoving(item.id)}>
          <Icon name="trash" size={19} color="#657269" />
        </Pressable>
      </View>
      {removing === item.id ? <View style={s.confirm}>
        <Text style={s.confirmText}>Remove “{item.name}” from the shared list?</Text>
        <View style={s.confirmActions}>
          <Pressable style={s.cancelButton} accessibilityRole="button" accessibilityLabel="Cancel"
            disabled={!!busy} onPress={() => setRemoving(undefined)}><Text style={s.cancelText}>Keep item</Text></Pressable>
          <Pressable style={s.confirmButton} accessibilityRole="button" accessibilityLabel="Confirm remove"
            disabled={!!busy} onPress={() => { void confirmRemove(item); }}><Text style={s.confirmButtonText}>Remove</Text></Pressable>
        </View>
      </View> : null}
    </View>;
  }

  function emptyList() {
    const searching = !!query.trim();
    const allPurchased = activeFilter === 'pending' && purchased.length > 0;
    return <View style={s.empty}>
      <View style={s.emptyIcon}><Icon name={searching ? 'search' : allPurchased ? 'check' : 'shopping'} size={30} /></View>
      <Text style={s.emptyTitle}>{searching ? 'No matching items' : allPurchased ? 'Everything is picked up' : activeFilter === 'purchased' ? 'Nothing purchased yet' : 'Start your shared list'}</Text>
      <Text style={s.emptyBody}>{searching ? 'Try another name or clear your search.' : allPurchased ? 'Your household is stocked. Need something else? Add it above.' : activeFilter === 'purchased' ? 'Items you check off will appear here. You can move them back anytime.' : 'Add something above, or choose a quick pick. Everyone in your apartment can help.'}</Text>
      {searching || allPurchased ? <Pressable style={s.emptyAction} accessibilityRole="button"
        onPress={() => { if (searching) setQuery(''); else setFilter('purchased'); }}>
        <Text style={s.link}>{searching ? 'Clear search' : 'View purchased items'}</Text>
      </Pressable> : !items.length ? <Pressable style={s.emptyAction} accessibilityRole="button"
        onPress={() => input.current?.focus()}><Text style={s.link}>Add your first item</Text></Pressable> : null}
    </View>;
  }

  if (!session) return null;
  return <Screen tabs contentStyle={s.content} refreshing={loading} onRefresh={() => { void refresh(); }}>
    <View style={s.header}>
      <View style={s.fill}>
        <View style={s.apartment}><Icon name="home" size={14} /><Text style={s.apartmentName} numberOfLines={1}>{session.apartment.name}</Text></View>
        <Text style={s.title}>Shopping list</Text>
        <Text style={s.subtitle}>Shared with your roommates.</Text>
      </View>
      <Pressable style={({ pressed }) => [s.refresh, pressed && s.pressed]} accessibilityRole="button"
        accessibilityLabel="Refresh list" accessibilityState={{ disabled: !!busy || loading }} disabled={!!busy || loading}
        onPress={() => { void refresh(); }}>
        {loading ? <ActivityIndicator color={green} /> : <Icon name="refresh" size={20} />}
      </Pressable>
    </View>

    <View style={s.summary}>
      <View style={s.summaryTop}>
        <View style={s.fill}>
          <Text style={s.summaryTitle}>{loaded ? items.length ? pending.length ? `${pending.length} ${pending.length === 1 ? 'item' : 'items'} to pick up` : 'All done. Nice teamwork!' : 'What’s missing at home?' : loading ? 'Getting your list…' : 'Your shared shopping list'}</Text>
          <Text style={s.summaryBody}>{loaded && items.length ? `${purchased.length} of ${items.length} ${items.length === 1 ? 'item' : 'items'} purchased` : 'One list for you and your roommates.'}</Text>
        </View>
        <View style={s.bag}><Icon name="shopping" size={30} color="#E2ECDC" /></View>
      </View>
      {loaded && items.length ? <View style={s.progressTrack} accessibilityRole="progressbar"
        accessibilityLabel="Shopping progress" accessibilityValue={{ min: 0, max: items.length, now: purchased.length }}>
        <View style={[s.progressFill, { width: `${purchased.length / items.length * 100}%` }]} />
      </View> : null}
    </View>

    <View style={s.addCard}>
      <Text style={s.cardTitle}>Add to the list</Text>
      <View style={s.addRow}>
        <TextInput ref={input} style={s.input} accessibilityLabel="Item name" placeholder="What do you need?"
          placeholderTextColor="#747F76" value={name} maxLength={120} editable={!busy} returnKeyType="done"
          onChangeText={value => { setName(value); setFormError(''); setFeedback(''); }} onSubmitEditing={() => { void submit(); }} />
        <Pressable style={({ pressed }) => [s.addButton, (!name.trim() || !!busy) && s.disabled, pressed && s.pressed]}
          accessibilityRole="button" accessibilityLabel="Add item" disabled={!!busy || !name.trim()}
          onPress={() => { void submit(); }}>
          {busy === 'add' ? <ActivityIndicator color="white" /> : <><Icon name="plus" color="white" size={18} /><Text style={s.addText}>Add</Text></>}
        </Pressable>
      </View>
      {availablePicks.length ? <View style={s.quickPicks}>
        <Text style={s.quickLabel}>Try:</Text>
        {availablePicks.map(pick => <Pressable key={pick} style={({ pressed }) => [s.chip, pressed && s.pressed]}
          accessibilityRole="button" accessibilityLabel={`Use ${pick}`} disabled={!!busy}
          onPress={() => { setName(pick); setFormError(''); setFeedback(''); input.current?.focus(); }}>
          <Icon name="plus" size={13} /><Text style={s.chipText}>{pick}</Text>
        </Pressable>)}
      </View> : null}
      {formError ? <Text style={s.error} accessibilityRole="alert">{formError}</Text> : null}
      {feedback ? <Text style={s.feedback} accessibilityLiveRegion="polite">{feedback}</Text> : null}
    </View>

    {error ? <View style={s.errorBox}>
      <Text style={s.error} accessibilityRole="alert">{error}</Text>
      <Pressable style={s.emptyAction} accessibilityRole="button" disabled={!!busy || loading}
        onPress={() => { void refresh(); }}><Text style={s.link}>Try refreshing</Text></Pressable>
    </View> : null}

    {loaded && items.length ? <>
      <View style={s.filters}>
        {([
          ['pending', 'To buy', pending.length], ['purchased', 'Purchased', purchased.length], ['all', 'All', items.length],
        ] as const).map(([value, label, count]) => <Pressable key={value} style={[s.filter, filter === value && s.selectedFilter]}
          accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: filter === value }}
          onPress={() => { setFilter(value); setRemoving(undefined); }}>
          <Text style={[s.filterText, filter === value && s.selectedFilterText]}>{label}</Text>
          <Text style={[s.filterCount, filter === value && s.selectedFilterText]}>{count}</Text>
        </Pressable>)}
      </View>
      <View style={s.searchBar}>
        <Icon name="search" size={18} color="#747F76" />
        <TextInput style={s.searchInput} accessibilityLabel="Search shopping list" placeholder="Find an item"
          placeholderTextColor="#747F76" value={query} onChangeText={setQuery} maxLength={120} autoCorrect={false} />
        {query ? <Pressable style={s.clearSearch} accessibilityRole="button" accessibilityLabel="Clear search"
          onPress={() => setQuery('')}><Icon name="close" size={16} color="#657269" /></Pressable> : null}
      </View>
    </> : null}

    <View style={s.listCard}>
      <View style={s.listHeading}>
        <Text style={s.cardTitle}>{filterTitle}</Text>
        {loaded ? <View style={s.countBadge}><Text style={s.countText}>{visible.length}</Text></View> : null}
      </View>
      {loading && !loaded ? <View style={s.empty}><ActivityIndicator color={green} /><Text style={s.emptyBody}>Loading your shared list…</Text></View>
        : loaded ? visible.length ? visible.map(itemRow) : emptyList()
          : <View style={s.empty}><Text style={s.emptyBody}>Your list couldn’t load. Try refreshing above.</Text></View>}
      {loaded && visible.length ? <Text style={s.listHint}>{activeFilter === 'purchased' ? 'Tap a checked item to move it back to To buy.' : 'Tap an item’s checkbox when you pick it up.'}</Text> : null}
    </View>
  </Screen>;
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 20, gap: 12, paddingBottom: 28 },
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  apartment: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  apartmentName: { flexShrink: 1, color: green, fontSize: 12, fontWeight: '600' },
  title: { color: '#182D21', fontSize: 30, fontWeight: '800', letterSpacing: -0.7 },
  subtitle: { color: '#596A5E', fontSize: 13, lineHeight: 20, marginTop: 5 },
  refresh: { backgroundColor: 'white', width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#DEE7DC' },
  summary: { backgroundColor: green, borderRadius: 20, padding: 16, gap: 10 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  summaryTitle: { color: 'white', fontSize: 20, lineHeight: 26, fontWeight: '700' },
  summaryBody: { color: '#D5E2D1', fontSize: 12, lineHeight: 18, marginTop: 5 },
  bag: { width: 44, height: 48, borderRadius: 14, backgroundColor: '#365F45', alignItems: 'center', justifyContent: 'center' },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: '#4A7055', overflow: 'hidden' },
  progressFill: { height: 5, borderRadius: 3, backgroundColor: '#C3DCB5' },
  addCard: { backgroundColor: 'white', borderRadius: 18, padding: 14, gap: 10, borderWidth: 1, borderColor: '#E3E9E0' },
  cardTitle: { color: '#23382A', fontSize: 17, fontWeight: '700' },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minWidth: 0, minHeight: 50, borderWidth: 1, borderColor: '#D7E0D3', borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, fontSize: 15, color: '#23382A', backgroundColor: '#FAFCF9' },
  addButton: { minHeight: 50, paddingHorizontal: 15, borderRadius: 12, backgroundColor: green, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' },
  addText: { color: 'white', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.7 },
  quickPicks: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignItems: 'center' },
  quickLabel: { color: '#637063', fontSize: 11, marginRight: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, minHeight: 44, borderRadius: 22, backgroundColor: '#EFF4EC' },
  chipText: { color: green, fontSize: 12, fontWeight: '600' },
  feedback: { color: green, fontSize: 12, lineHeight: 18 },
  error: { color: '#963A30', fontSize: 13, lineHeight: 20 },
  errorBox: { padding: 14, gap: 3, borderRadius: 12, backgroundColor: '#FFF0ED' },
  filters: { backgroundColor: '#E5ECE1', padding: 4, borderRadius: 14, flexDirection: 'row', gap: 3 },
  filter: { flex: 1, minHeight: 44, paddingHorizontal: 5, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5 },
  selectedFilter: { backgroundColor: 'white' },
  filterText: { fontSize: 12, fontWeight: '600', color: '#586953' },
  selectedFilterText: { color: green },
  filterCount: { fontSize: 11, color: '#586953', fontWeight: '600' },
  searchBar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 4, borderRadius: 12, borderWidth: 1, borderColor: '#DDE5D9', backgroundColor: '#FAFCF9', gap: 9 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 46, color: '#23382A', fontSize: 14, paddingVertical: 11 },
  clearSearch: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  listCard: { backgroundColor: 'white', borderRadius: 18, borderWidth: 1, borderColor: '#E3E9E0', overflow: 'hidden' },
  listHeading: { paddingHorizontal: 16, paddingTop: 17, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  countBadge: { backgroundColor: '#EDF3E8', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3 },
  countText: { color: green, fontSize: 11, fontWeight: '700' },
  listHint: { paddingHorizontal: 16, paddingTop: 11, paddingBottom: 16, color: '#637063', fontSize: 12, lineHeight: 18 },
  itemWrap: { borderTopWidth: 1, borderTopColor: '#EDF1E9' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 7, minHeight: 76 },
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingVertical: 14 },
  checkbox: { width: 26, height: 26, borderWidth: 1.6, borderColor: '#8CA484', borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: green, borderColor: green },
  itemName: { color: '#25372A', fontSize: 16, fontWeight: '600', lineHeight: 23 },
  itemMeta: { color: '#637063', fontSize: 11, lineHeight: 16, marginTop: 3 },
  purchased: { textDecorationLine: 'line-through', color: '#697767' },
  deleteButton: { width: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  confirm: { backgroundColor: '#FFF6F2', padding: 14, gap: 10 },
  confirmText: { color: '#753E35', fontSize: 13, lineHeight: 20 },
  confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  cancelButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 9, backgroundColor: 'white' },
  cancelText: { color: '#435845', fontSize: 13, fontWeight: '600' },
  confirmButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 17, borderRadius: 9, backgroundColor: '#A04335' },
  confirmButtonText: { color: 'white', fontSize: 13, fontWeight: '600' },
  empty: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 24, paddingBottom: 28, gap: 10 },
  emptyIcon: { width: 62, height: 62, borderRadius: 22, backgroundColor: '#F0F5EB', alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#23382A', textAlign: 'center' },
  emptyBody: { color: '#637063', fontSize: 13, lineHeight: 21, textAlign: 'center' },
  emptyAction: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  link: { color: green, fontSize: 13, fontWeight: '700' },
});

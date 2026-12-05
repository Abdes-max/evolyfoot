import { colors } from "@evolyfoot/design-tokens";
import { useState } from "react";
import { RefreshControl } from "react-native";

// Tirer la liste vers le bas pour la recharger, sans quitter l'écran (séances, matchs, observations).
export function usePullToRefresh(reload: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  async function onRefresh() {
    setRefreshing(true);
    await reload().catch(() => undefined);
    setRefreshing(false);
  }
  return <RefreshControl onRefresh={onRefresh} refreshing={refreshing} tintColor={colors.primary} />;
}

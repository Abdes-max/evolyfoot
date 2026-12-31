import { createSnackbarStore, snackbarColors, type SnackbarKind } from "@evolyfoot/domain";
import { useEffect, useSyncExternalStore } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export const snackbar = createSnackbarStore((task, delayMs) => setTimeout(task, delayMs));

// Messages en haut de tous les écrans. À poser aussi dans une fenêtre `Modal` qui montre des messages :
// elle passe au-dessus de celui de la racine.
export function SnackbarHost() {
  const messages = useSyncExternalStore(snackbar.subscribe, snackbar.getMessages, snackbar.getMessages);
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + 8 }]}>
      {messages.map((message) => (
        <View
          accessibilityLiveRegion={message.kind === "error" ? "assertive" : "polite"}
          accessibilityRole="alert"
          key={message.id}
          style={[styles.item, { backgroundColor: snackbarColors[message.kind] }]}
        >
          <Text style={styles.text}>{message.text}</Text>
          <TouchableOpacity accessibilityLabel="Fermer le message" accessibilityRole="button" onPress={() => snackbar.dismiss(message.id)} style={styles.close}>
            <Text style={styles.closeText}>×</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

// Envoie `text` dans la snackbar dès qu'il est rempli, puis le vide par `onShown` : la même erreur se
// réaffiche à l'essai suivant. Sans `kind`, la couleur vient du texte (snackbarKindOf).
export function SnackbarMessage({ text, kind, onShown }: { text: string | null | undefined; kind?: SnackbarKind; onShown?: (empty: "") => void }) {
  useEffect(() => {
    if (!text) return;
    snackbar.show(text, kind);
    onShown?.("");
  }, [text, kind, onShown]);
  return null;
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: 16, right: 16, zIndex: 1000, elevation: 20, gap: 8 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 16,
    paddingRight: 4,
    paddingVertical: 4,
    borderRadius: 10,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  text: { flex: 1, color: "#fff", fontSize: 15, lineHeight: 20, fontWeight: "600" },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  closeText: { color: "#fff", fontSize: 24, lineHeight: 28 },
});

import { colors, radii, spacing } from "@evolyfoot/design-tokens";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Screen } from "../components/screen";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth-context";
import { themedStyles } from "../lib/themed-styles";
import { SnackbarMessage } from "../components/snackbar";

interface Message {
  id: string;
  authorRole: "coach" | "player";
  authorName: string;
  text: string;
  createdAt: string;
}

function formatTime(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime())
    ? ""
    : parsed.toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const refreshMs = 30_000;

export default function MessagesScreen() {
  const { sessionToken } = useAuth();
  const [messages, setMessages] = useState<readonly Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  // Reste dans la page : relu toutes les 30 secondes, il relancerait une snackbar à chaque fois hors connexion.
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    const response = await apiFetch("/api/joueur/messages", { sessionToken }).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (response?.ok) {
      setMessages(body?.messages ?? []);
      setLoadError("");
    } else {
      setLoadError("Impossible de charger les messages.");
    }
  }, [sessionToken]);

  // Chargé à l'ouverture, puis toutes les 30 secondes tant que l'écran est affiché : un message du coach
  // apparaît sans quitter l'écran.
  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => void load(), refreshMs);
      return () => clearInterval(timer);
    }, [load]),
  );

  async function send() {
    const text = draft.trim();
    if (!text) {
      return;
    }
    setSending(true);
    setError("");
    const response = await apiFetch("/api/joueur/messages", {
      method: "POST",
      sessionToken,
      body: JSON.stringify({ text }),
    }).catch(() => null);
    const body = await response?.json().catch(() => null);
    setSending(false);
    if (!response?.ok || !body?.message) {
      setError("Le message n’est pas parti, réessaie.");
      return;
    }
    setMessages((current) => [...current, body.message]);
    setDraft("");
  }

  return (
    <Screen onRefresh={load} stickToBottom title="Messages">
      {messages.length === 0 && !loadError ? <Text style={styles.note}>Écris ici à ton éducateur.</Text> : null}
      {messages.map((message) => {
        const mine = message.authorRole === "player";
        return (
          <View key={message.id} style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
            {!mine ? <Text style={styles.author}>{message.authorName}</Text> : null}
            <Text style={[styles.text, mine && styles.textMine]}>{message.text}</Text>
            <Text style={[styles.time, mine && styles.timeMine]}>{formatTime(message.createdAt)}</Text>
          </View>
        );
      })}
      {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
      <SnackbarMessage kind="error" onShown={setError} text={error} />
      <TextInput
        accessibilityLabel="Ton message"
        multiline
        onChangeText={setDraft}
        placeholder="Ton message"
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={draft}
      />
      <TouchableOpacity
        accessibilityRole="button"
        disabled={sending || !draft.trim()}
        onPress={send}
        style={[styles.send, (sending || !draft.trim()) && styles.sendDisabled]}
      >
        <Text style={styles.sendText}>{sending ? "Envoi…" : "Envoyer"}</Text>
      </TouchableOpacity>
    </Screen>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    note: { color: colors.muted, fontSize: 14, marginBottom: spacing.md },
    bubble: { maxWidth: "85%", padding: 12, marginBottom: spacing.sm, borderRadius: radii.sm },
    mine: { alignSelf: "flex-end", backgroundColor: colors.primary },
    theirs: { alignSelf: "flex-start", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primaryDark },
    author: { color: colors.lime, fontSize: 12, fontWeight: "800", marginBottom: 2 },
    text: { color: colors.ink, fontSize: 14, lineHeight: 20 },
    textMine: { color: colors.primaryInk, fontWeight: "600" },
    time: { marginTop: 4, color: colors.muted, fontSize: 12, fontWeight: "700" },
    timeMine: { color: "rgba(6,35,48,0.65)", textAlign: "right" },
    error: { color: colors.danger, fontSize: 13, marginVertical: spacing.sm },
    input: {
      minHeight: 76,
      marginTop: spacing.md,
      padding: 12,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      color: colors.ink,
      fontSize: 15,
      textAlignVertical: "top",
    },
    send: { minHeight: 46, marginTop: spacing.sm, alignItems: "center", justifyContent: "center", borderRadius: radii.sm, backgroundColor: colors.primary },
    sendDisabled: { opacity: 0.5 },
    sendText: { color: colors.primaryInk, fontSize: 14, fontWeight: "900" },
  }),
);

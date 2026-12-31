import { colors, radii, spacing } from "@evolyfoot/design-tokens";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { themedStyles } from "../lib/themed-styles";

// Code à recopier dans EvolyFoot Vision pour y importer l'équipe : il sert une seule fois.
export function ShareWithVision({ apiRequest }: { apiRequest: (path: string, init?: Omit<RequestInit, "headers">) => Promise<Response | null> }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setError("");
    const response = await apiRequest("/api/team/share-code", { method: "POST" });
    const body = await response?.json().catch(() => null);
    if (response?.ok) {
      setCode(body.code);
    } else {
      setCode("");
      setError(typeof body?.error === "string" ? body.error : "Le code n’a pas pu être créé.");
    }
    setBusy(false);
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Envoyer l’équipe vers Vision</Text>
      <Text style={styles.hint}>
        Vision reçoit le nom de l’équipe, la catégorie et, pour chaque joueur, prénom, nom, poste, numéro et pied fort. Ni photo, ni date de naissance, ni
        contact.
      </Text>
      {code ? (
        <View accessibilityLiveRegion="polite" style={styles.result}>
          <Text selectable style={styles.code}>
            {code}
          </Text>
          <Text style={styles.hint}>Dans Vision, ouvre Équipes, puis « Importer depuis EvolyFoot Coach ». Ce code sert une fois, pendant 10 minutes.</Text>
        </View>
      ) : null}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPress={() => void create()}
        style={styles.button}
      >
        {busy ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.buttonText}>{code ? "Créer un autre code" : "Créer un code"}</Text>}
      </TouchableOpacity>
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    card: { marginTop: 12, padding: spacing.md, gap: 8, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
    title: { fontSize: 13, fontWeight: "800", color: colors.ink },
    hint: { fontSize: 12, lineHeight: 16, color: colors.muted },
    result: { gap: 6 },
    code: { fontSize: 26, fontWeight: "800", letterSpacing: 2, color: colors.ink },
    error: { fontSize: 12, fontWeight: "700", color: colors.danger },
    button: { minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: radii.sm, borderWidth: 1, borderColor: colors.primary },
    buttonText: { fontSize: 13, fontWeight: "800", color: colors.primary },
  }),
);

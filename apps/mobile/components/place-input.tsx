import { colors, radii } from "@evolyfoot/design-tokens";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useAuth } from "../lib/auth-context";
import { PinIcon } from "./icons";
import { openInMaps } from "../lib/open-in-maps";
import { themedStyles } from "../lib/themed-styles";

const searchDelayMs = 300;
const minQueryLength = 3;

// Champ « Lieu » du web (place-input.tsx) : propose des adresses pendant la frappe, sans obliger à
// en choisir une -- un terrain annexe sans adresse se saisit librement.
export function PlaceInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { apiRequest } = useAuth();
  const [places, setPlaces] = useState<readonly string[]>([]);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    if (!typing || value.trim().length < minQueryLength) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const response = await apiRequest(`/api/places?q=${encodeURIComponent(value.trim())}`);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (!cancelled) {
        setPlaces(Array.isArray(body?.places) ? body.places : []);
      }
    }, searchDelayMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [apiRequest, typing, value]);

  function choose(place: string) {
    onChange(place);
    setTyping(false);
    setPlaces([]);
  }

  return (
    <View>
      <TextInput
        accessibilityLabel="Lieu"
        onChangeText={(text) => {
          setTyping(true);
          if (text.trim().length < minQueryLength) {
            setPlaces([]);
          }
          onChange(text);
        }}
        placeholder="Stade, gymnase ou adresse"
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={value}
      />
      {typing && places.length > 0 && (
        <View style={styles.suggestions}>
          {places.map((place) => (
            <TouchableOpacity accessibilityRole="button" key={place} onPress={() => choose(place)} style={styles.suggestion}>
              <Text style={styles.suggestionText}>{place}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {value.trim() && !(typing && places.length > 0) ? (
        <TouchableOpacity accessibilityRole="link" hitSlop={6} onPress={() => void openInMaps(value)}>
          <View style={styles.mapRow}>
            <PinIcon color={colors.primary} size={16} />
            <Text style={styles.map}>Ouvrir dans une appli de cartes</Text>
          </View>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    input: { backgroundColor: colors.paper, borderColor: colors.line, borderWidth: 1, borderRadius: radii.sm, padding: 12, color: colors.ink, marginTop: 8 },
    suggestions: { marginTop: 4, borderWidth: 1, borderColor: colors.line, borderRadius: radii.sm, overflow: "hidden" },
    suggestion: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.surface },
    suggestionText: { fontSize: 13, color: colors.ink },
    mapRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
    map: { fontSize: 12, fontWeight: "800", color: colors.primary },
  }),
);

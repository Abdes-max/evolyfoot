import { colors, radii, spacing } from "@evolyfoot/design-tokens";
import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from "react-native";
import { themedStyles } from "../lib/themed-styles";

export interface SelectOption {
  value: string;
  label: string;
}

// Menu déroulant (équivalent du <select> du web) : un champ qui affiche le choix courant, puis une liste en bas
// d'écran pour choisir. Remplace les rangées de pastilles quand les choix sont nombreux (formations, joueurs).
// Sans `value` (ou avec une valeur absente des options), le champ montre `placeholder` : c'est alors une liste
// d'actions (« Ajouter un buteur ») plutôt qu'un réglage.
export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder = "Choisir…",
  disabled = false,
  showLabel = true,
  style,
}: {
  label: string;
  value?: string | null;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  // Libellé déjà affiché par l'écran au-dessus du champ : gardé pour les lecteurs d'écran et le titre de la liste.
  showLabel?: boolean;
  // Placement dans une rangée (ex. `styles.inRow`, exporté ci-dessous).
  style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <View style={[styles.field, style]}>
      {showLabel ? <Text style={styles.label}>{label}</Text> : null}
      <TouchableOpacity
        accessibilityHint="Ouvre la liste des choix"
        accessibilityLabel={`${label} : ${selected?.label ?? placeholder}`}
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled || options.length === 0}
        onPress={() => setOpen(true)}
        style={[styles.control, (disabled || options.length === 0) && styles.disabled]}
      >
        <Text numberOfLines={1} style={[styles.value, !selected && styles.placeholder]}>
          {selected?.label ?? placeholder}
        </Text>
        <Text style={styles.chevron}>▾</Text>
      </TouchableOpacity>

      <Modal animationType="slide" onRequestClose={() => setOpen(false)} transparent visible={open}>
        <TouchableOpacity
          accessibilityLabel="Fermer la liste"
          accessibilityRole="button"
          activeOpacity={1}
          onPress={() => setOpen(false)}
          style={styles.overlay}
        >
          <View onStartShouldSetResponder={() => true} style={styles.sheet}>
            <Text style={styles.sheetTitle}>{label}</Text>
            <ScrollView>
              {options.map((option) => {
                const current = option.value === value;
                return (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityState={{ selected: current }}
                    key={option.value}
                    onPress={() => {
                      setOpen(false);
                      if (!current) onChange(option.value);
                    }}
                    style={[styles.option, current && styles.optionCurrent]}
                  >
                    <Text style={[styles.optionText, current && styles.optionTextCurrent]}>{option.label}</Text>
                    {current ? <Text style={styles.optionTextCurrent}>✓</Text> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    field: { gap: 6 },
    label: { color: colors.muted, fontSize: 12, fontWeight: "700" },
    control: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radii.sm,
      backgroundColor: colors.surface,
    },
    disabled: { opacity: 0.5 },
    value: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: "700" },
    placeholder: { color: colors.muted, fontWeight: "600" },
    chevron: { color: colors.muted, fontSize: 14 },
    overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(3,6,10,0.6)" },
    sheet: {
      maxHeight: "70%",
      paddingTop: spacing.md,
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.xl,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      backgroundColor: colors.surface,
    },
    sheetTitle: { color: colors.ink, fontSize: 16, fontWeight: "800", marginBottom: spacing.sm },
    option: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      borderRadius: radii.sm,
    },
    optionCurrent: { backgroundColor: colors.primarySoft },
    optionText: { color: colors.ink, fontSize: 15 },
    optionTextCurrent: { color: colors.primary, fontSize: 15, fontWeight: "800" },
  }),
);

// Deux menus côte à côte qui passent l'un sous l'autre sur un écran étroit.
export const selectInRow: ViewStyle = { flexGrow: 1, flexBasis: 140 };

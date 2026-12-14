import { colors, radii, spacing } from "@evolyfoot/design-tokens";
import { playerPositionCodes, playerPositions } from "@evolyfoot/domain";
import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { themedStyles } from "../lib/themed-styles";

export interface PickablePlayer {
  id: string;
  name: string;
  position?: string | null;
  jerseyNumber?: string | null;
}

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("") || "?"
  );
}

function positionLabel(position: string | null | undefined): string {
  if (!position || !(playerPositions as readonly string[]).includes(position)) return "Poste à renseigner";
  return `${position} (${playerPositionCodes[position as keyof typeof playerPositionCodes]})`;
}

// Fenêtre « Choisir un joueur » de la composition, même présentation que sur le web
// (player-picker.tsx) : recherche, puis une ligne par joueur avec son poste et son numéro.
export function PlayerPicker({
  visible,
  title,
  players,
  currentPlayerId,
  statusOf,
  onPick,
  onClear,
  clearLabel = "Retirer du poste",
  currentPlayerName,
  onClose,
  captainPlayerId,
  onToggleCaptain,
}: {
  visible: boolean;
  title: string;
  players: readonly PickablePlayer[];
  currentPlayerId?: string | null;
  statusOf?: (playerId: string) => string | null;
  onPick: (playerId: string) => void;
  onClear?: () => void;
  // Libellé du bouton qui retire le joueur en place (« Retirer du poste », « Retirer du banc »).
  clearLabel?: string;
  // Nom du joueur en place quand il n'est pas dans `players` (banc : la liste est alors vide).
  currentPlayerName?: string;
  onClose: () => void;
  captainPlayerId?: string | null;
  onToggleCaptain?: (playerId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase("fr");
  const shown = players.filter((player) => !needle || player.name.toLocaleLowerCase("fr").includes(needle));
  const currentName = players.find((player) => player.id === currentPlayerId)?.name ?? currentPlayerName ?? "Joueur en place";

  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={visible}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Text style={styles.title}>{title}</Text>
            <TouchableOpacity accessibilityLabel="Fermer" accessibilityRole="button" onPress={onClose} style={styles.close}>
              <Text style={styles.closeText}>×</Text>
            </TouchableOpacity>
          </View>
          {currentPlayerId && onClear ? (
            <View style={styles.current}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initials(currentName)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.meta}>En place</Text>
                <Text numberOfLines={1} style={styles.name}>
                  {currentName}
                </Text>
              </View>
              <TouchableOpacity accessibilityLabel={`${clearLabel} : ${currentName}`} accessibilityRole="button" onPress={onClear} style={styles.remove}>
                <Text style={styles.removeText}>{clearLabel}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          <TextInput
            accessibilityLabel="Rechercher un joueur"
            onChangeText={setQuery}
            placeholder="Rechercher un joueur"
            placeholderTextColor={colors.muted}
            style={styles.search}
            value={query}
          />
          {currentPlayerId && onToggleCaptain ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: captainPlayerId === currentPlayerId }}
              onPress={() => onToggleCaptain(currentPlayerId)}
              style={[styles.captain, captainPlayerId === currentPlayerId && styles.captainActive]}
            >
              <View style={styles.captainBadge}>
                <Text style={styles.captainBadgeText}>C</Text>
              </View>
              <Text style={styles.captainText}>
                {captainPlayerId === currentPlayerId
                  ? `${players.find((player) => player.id === currentPlayerId)?.name ?? "Ce joueur"} est capitaine · retirer le brassard`
                  : `Nommer ${players.find((player) => player.id === currentPlayerId)?.name ?? "ce joueur"} capitaine`}
              </Text>
            </TouchableOpacity>
          ) : null}
          <ScrollView>
            {shown.map((player) => {
              const status = statusOf?.(player.id) ?? null;
              const current = player.id === currentPlayerId;
              return (
                <TouchableOpacity
                  accessibilityLabel={`${player.name}${status ? `, ${status}` : ""}`}
                  accessibilityRole="button"
                  key={player.id}
                  onPress={() => onPick(player.id)}
                  style={[styles.row, current && styles.rowCurrent]}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{initials(player.name)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{player.name}</Text>
                    <Text style={styles.meta}>
                      {positionLabel(player.position)}
                      {status ? <Text style={styles.status}> · {status}</Text> : null}
                    </Text>
                  </View>
                  <Text style={styles.number}>{player.jerseyNumber || ""}</Text>
                </TouchableOpacity>
              );
            })}
            {shown.length === 0 ? <Text style={styles.empty}>Aucun joueur ne correspond.</Text> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(3,6,10,0.7)" },
    sheet: {
      maxHeight: "82%",
      paddingTop: spacing.md,
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.lg,
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
    },
    head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.sm },
    title: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: "900" },
    close: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.paper },
    closeText: { color: colors.ink, fontSize: 20, fontWeight: "700" },
    search: {
      padding: 12,
      marginBottom: spacing.sm,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.paper,
      color: colors.ink,
    },
    current: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginBottom: spacing.sm,
      padding: 10,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radii.md,
      backgroundColor: colors.paper,
    },
    remove: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: radii.sm,
      backgroundColor: colors.dangerSoft,
    },
    removeText: { color: colors.danger, fontSize: 13, fontWeight: "800" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: radii.sm },
    rowCurrent: { backgroundColor: colors.paper },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.paper,
    },
    avatarText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
    name: { color: colors.ink, fontSize: 14, fontWeight: "800" },
    meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
    status: { color: colors.primary, fontWeight: "800" },
    number: { color: colors.muted, opacity: 0.6, fontSize: 24, fontWeight: "900", fontStyle: "italic" },
    captain: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 12,
      marginBottom: spacing.sm,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: colors.warn,
    },
    captainActive: { borderStyle: "solid", backgroundColor: "rgba(245,169,62,0.12)" },
    captainBadge: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.warn },
    captainBadgeText: { color: colors.primaryInk, fontSize: 12, fontWeight: "900" },
    captainText: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: "700" },
    empty: { color: colors.muted, fontSize: 13, textAlign: "center", padding: spacing.md },
  }),
);

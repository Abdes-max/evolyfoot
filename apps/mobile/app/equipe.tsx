import { colors, radii, spacing, fonts } from "@evolyfoot/design-tokens";
import { playerPositionCodes, playerPositions, teamLineupMaxSubstitutes, type CompetitionLineup, type GameFormat } from "@evolyfoot/domain";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { CollapsibleSection } from "../components/collapsible-section";
import { CompetitionLineupEditor } from "../components/competition-lineup";
import { PencilIcon, TrashIcon } from "../components/icons";
import { PlayerAvatar } from "../components/player-avatar";
import { ActivityIndicator, Alert, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { ShareWithVision } from "../components/share-with-vision";
import { TeamCrest } from "../components/team-crest";
import { useAuth } from "../lib/auth-context";
import { useUnread } from "../lib/push";
import { pickTeamLogo } from "../lib/team-logo";
import { PagePhoto } from "../components/page-photo";
import { usePhotoHeaderHeight } from "../lib/photo-header";
import { themedStyles } from "../lib/themed-styles";

// Même regroupement que la page Équipe du web : par poste, dans l’ordre du terrain, puis par numéro.
const positionGroups = [...playerPositions.map((position) => ({ key: position as string, label: position as string })), { key: "", label: "Sans poste" }];

export default function EquipeScreen() {
  const headerHeight = usePhotoHeaderHeight();
  const { team, roster, addPlayer, renamePlayer, removePlayer, saveTeamLogo, sessionToken, apiRequest } = useAuth();
  // Compo type de l'équipe (indépendante des matchs) : undefined tant qu'elle n'est pas chargée.
  const [teamLineup, setTeamLineup] = useState<CompetitionLineup | null | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      apiRequest("/api/team/lineup")
        .then((response) => (response?.ok ? response.json() : null))
        .then((body) => {
          if (!cancelled) setTeamLineup(body?.lineup ?? null);
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [apiRequest]),
  );
  const { pendingTutorPlayerIds } = useUnread(sessionToken);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState("");

  // Choisit un logo dans la galerie, ou retire l'actuel (`remove`).
  async function changeLogo(remove = false) {
    setLogoBusy(true);
    setLogoError("");
    try {
      const logo = remove ? null : await pickTeamLogo();
      if (!remove && logo === null) return;
      const result = await saveTeamLogo(logo);
      if (!result.ok) setLogoError(result.error);
    } catch {
      setLogoError("Cette image n’a pas pu être lue.");
    } finally {
      setLogoBusy(false);
    }
  }

  const [newFirstName, setNewFirstName] = useState("");
  const [newLastName, setNewLastName] = useState("");
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingFirstName, setEditingFirstName] = useState("");
  const [editingLastName, setEditingLastName] = useState("");
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);

  async function submitAdd() {
    if (!newFirstName.trim() || !newLastName.trim()) {
      setAddError("Indique un prénom et un nom.");
      return;
    }
    setAdding(true);
    setAddError("");
    const result = await addPlayer(newFirstName, newLastName);
    setAdding(false);
    if (!result.ok) {
      setAddError(result.error);
      return;
    }
    setNewFirstName("");
    setNewLastName("");
  }

  function startEditing(id: string, firstName: string, lastName: string) {
    setEditingId(id);
    setEditingFirstName(firstName);
    setEditingLastName(lastName);
    setRowError(null);
  }

  async function confirmRename(id: string) {
    if (!editingFirstName.trim() || !editingLastName.trim()) {
      setRowError({ id, message: "Indique un prénom et un nom." });
      return;
    }
    const result = await renamePlayer(id, editingFirstName, editingLastName);
    if (!result.ok) {
      setRowError({ id, message: result.error });
      return;
    }
    setEditingId(null);
  }

  async function remove(id: string) {
    const result = await removePlayer(id);
    if (!result.ok) {
      setRowError({ id, message: result.error });
    }
  }

  // La corbeille demande confirmation : un toucher à côté du crayon ne retire plus un joueur par erreur.
  function confirmRemove(id: string, name: string) {
    Alert.alert(`Retirer ${name} ?`, "Le joueur quitte l’effectif de l’équipe.", [
      { text: "Annuler", style: "cancel" },
      { text: "Retirer", style: "destructive", onPress: () => void remove(id) },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <PagePhoto />
      <ScrollView contentContainerStyle={[styles.page, { paddingTop: headerHeight }]}>
        <Text style={styles.step}>MON ÉQUIPE</Text>
        <Text style={styles.title}>Ton équipe.</Text>
        {team && (
          <View style={styles.teamCard}>
            <TeamCrest logo={team.logo} name={team.name} size={52} />
            <View style={{ flex: 1 }}>
              <Text style={styles.teamName}>{team.name}</Text>
              <Text style={styles.teamSummary}>
                {team.ageGroup} · Foot à {team.gameFormat} · {roster.length} joueur{roster.length > 1 ? "s" : ""}
              </Text>
              <View style={{ flexDirection: "row", gap: 16, marginTop: 6 }}>
                <TouchableOpacity accessibilityRole="button" disabled={logoBusy} hitSlop={6} onPress={() => void changeLogo()}>
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "800" }}>
                    {logoBusy ? "Envoi…" : team.logo ? "Changer le logo" : "Choisir un logo"}
                  </Text>
                </TouchableOpacity>
                {team.logo ? (
                  <TouchableOpacity accessibilityRole="button" disabled={logoBusy} hitSlop={6} onPress={() => void changeLogo(true)}>
                    <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "800" }}>Retirer</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {logoError ? <Text style={{ color: colors.danger, fontSize: 12, marginTop: 4 }}>{logoError}</Text> : null}
            </View>
          </View>
        )}

        {!team && (
          <Link asChild href="/onboarding">
            <TouchableOpacity accessibilityRole="button" style={styles.noTeamLink}>
              <Text style={styles.noTeamText}>Configure d’abord ton équipe →</Text>
            </TouchableOpacity>
          </Link>
        )}

        <TouchableOpacity accessibilityRole="link" onPress={() => router.push("/statistiques")} style={styles.statsLink}>
          <Text style={styles.statsLinkText}>Statistiques de l’équipe</Text>
          <Text style={styles.statsLinkText}>→</Text>
        </TouchableOpacity>

        {team && teamLineup !== undefined ? (
          <CollapsibleSection
            style={{ marginTop: spacing.lg }}
            summary={
              teamLineup?.lineup.length
                ? `${teamLineup.lineup.length} titulaires · ${teamLineup.substitutePlayerIds.length} remplaçants · foot à ${teamLineup.gameFormat}`
                : "Facultative"
            }
            title="Compo type"
          >
            <Text style={styles.lineupHint}>{`Ta composition de référence, sans lien avec un match : jusqu’à ${teamLineupMaxSubstitutes} remplaçants.`}</Text>
            <View style={{ marginTop: spacing.md }}>
              <CompetitionLineupEditor
                defaultGameFormat={(team.gameFormat ?? 8) as GameFormat}
                initial={teamLineup}
                lineupUrl="/api/team/lineup"
                maxBench={teamLineupMaxSubstitutes}
                players={roster}
                startLabel="Préparer la compo type"
              />
            </View>
          </CollapsibleSection>
        ) : null}

        <Text style={styles.label}>Ajouter un joueur</Text>
        <View style={styles.addRow}>
          <TextInput accessibilityLabel="Prénom du joueur" onChangeText={setNewFirstName} placeholder="Prénom" style={styles.input} value={newFirstName} />
          <TextInput accessibilityLabel="Nom du joueur" onChangeText={setNewLastName} placeholder="Nom" style={styles.input} value={newLastName} />
          <TouchableOpacity accessibilityRole="button" disabled={adding} onPress={submitAdd} style={styles.addButton}>
            <Text style={styles.addButtonText}>{adding ? "Ajout…" : "Ajouter"}</Text>
          </TouchableOpacity>
        </View>
        {addError ? <Text style={styles.fieldError}>{addError}</Text> : null}

        {positionGroups.map((group) => {
          const members = roster
            .filter((player) => (player.position && (playerPositions as readonly string[]).includes(player.position) ? player.position : "") === group.key)
            .sort((a, b) => (Number(a.jerseyNumber) || 99) - (Number(b.jerseyNumber) || 99) || a.name.localeCompare(b.name, "fr"));
          if (members.length === 0) return null;
          return (
            <View key={group.key || "none"}>
              <Text style={styles.groupTitle}>{group.label}</Text>
              {members.map((player) => (
                <View key={player.id} style={styles.row}>
                  {editingId === player.id ? (
                    <>
                      <TextInput
                        accessibilityLabel={`Prénom de ${player.name}`}
                        onChangeText={setEditingFirstName}
                        style={styles.rowInput}
                        value={editingFirstName}
                      />
                      <TextInput
                        accessibilityLabel={`Nom de ${player.name}`}
                        onChangeText={setEditingLastName}
                        style={styles.rowInput}
                        value={editingLastName}
                      />
                      <View style={styles.rowActions}>
                        <TouchableOpacity accessibilityRole="button" onPress={() => confirmRename(player.id)} style={styles.rowButton}>
                          <Text style={styles.rowButtonText}>Enregistrer</Text>
                        </TouchableOpacity>
                        <TouchableOpacity accessibilityRole="button" onPress={() => setEditingId(null)} style={styles.rowButton}>
                          <Text style={styles.rowButtonText}>Annuler</Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  ) : (
                    <>
                      <TouchableOpacity
                        accessibilityHint="Ouvre la fiche du joueur"
                        accessibilityRole="link"
                        onPress={() => router.push(`/equipe/${player.id}`)}
                        style={styles.rowNameLink}
                      >
                        <PlayerAvatar name={player.name} photo={player.photo} style={styles.avatar} textStyle={styles.avatarText} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowName}>{player.name}</Text>
                          {pendingTutorPlayerIds.includes(player.id) ? (
                            <View style={styles.tutorRequest}>
                              <Text style={styles.tutorRequestText}>Demande de tuteur</Text>
                            </View>
                          ) : null}
                          <Text style={styles.rowPosition}>
                            {group.key ? `${group.key} (${playerPositionCodes[group.key as keyof typeof playerPositionCodes]})` : "Poste à renseigner"}
                          </Text>
                        </View>
                        <Text style={styles.jersey}>{player.jerseyNumber || "–"}</Text>
                      </TouchableOpacity>
                      <View style={styles.rowActions}>
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Renommer ${player.name}`}
                          onPress={() => startEditing(player.id, player.firstName, player.lastName)}
                          style={styles.iconButton}
                        >
                          <PencilIcon color={colors.ink} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          accessibilityLabel={`Retirer ${player.name}`}
                          accessibilityRole="button"
                          onPress={() => confirmRemove(player.id, player.name)}
                          style={styles.iconButton}
                        >
                          <TrashIcon color={colors.danger} />
                        </TouchableOpacity>
                      </View>
                    </>
                  )}
                  {rowError?.id === player.id ? <Text style={styles.fieldError}>{rowError.message}</Text> : null}
                </View>
              ))}
            </View>
          );
        })}
        {roster.length === 0 && <Text style={styles.empty}>Aucun joueur pour l’instant.</Text>}
        {/* Réglage ponctuel de l'équipe : après les joueurs, qu'on consulte bien plus souvent. */}
        {team && <TeamCalendarFeeds apiRequest={apiRequest} />}
        {team && <ShareWithVision apiRequest={apiRequest} />}
      </ScrollView>
    </SafeAreaView>
  );
}

interface CalendarFeed {
  id: string;
  name: string;
  url: string;
  createdAt: string;
  lastSyncedAt: string | null;
  lastError: string | null;
  upcomingMatchCount: number;
}

const feedDateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });

function plural(count: number, word: string): string {
  return `${count} ${word}${count > 1 ? "s" : ""}`;
}

async function errorOf(response: Response | null, fallback: string): Promise<string> {
  const body = await response?.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : fallback;
}

// Calendriers abonnés de l'équipe (FFF, ligue, district...) : ajout par lien .ics ou webcal://, suppression avec les
// matchs à venir qu'ils ont importés (les matchs joués sont gardés).
function TeamCalendarFeeds({ apiRequest }: { apiRequest: (path: string, init?: Omit<RequestInit, "headers">) => Promise<Response | null> }) {
  const [feeds, setFeeds] = useState<CalendarFeed[]>([]);
  const [input, setInput] = useState("");
  // « adding » ou l'id du calendrier en cours de suppression : chaque bouton montre son propre état.
  const [pending, setPending] = useState<string | null>(null);
  const busy = pending !== null;
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      apiRequest("/api/team/calendar-feeds")
        .then((response) => (response?.ok ? response.json() : null))
        .then((body) => {
          if (!cancelled && Array.isArray(body?.feeds)) setFeeds(body.feeds);
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [apiRequest]),
  );

  async function add() {
    const url = input.trim();
    if (!url || busy) return;
    setPending("adding");
    setError("");
    setNotice("");
    const response = await apiRequest("/api/team/calendar-feeds", { method: "POST", body: JSON.stringify({ url }) });
    if (response?.ok) {
      const body = await response.json().catch(() => null);
      if (Array.isArray(body?.feeds)) {
        const list: CalendarFeed[] = body.feeds;
        const added = list.find((feed) => !feeds.some((known) => known.id === feed.id));
        setFeeds(list);
        setNotice(added ? `« ${added.name} » ajouté : ${plural(added.upcomingMatchCount, "match")} à venir.` : "Calendrier ajouté.");
      }
      setInput("");
    } else {
      setError(await errorOf(response, "Le calendrier n’a pas pu être ajouté."));
    }
    setPending(null);
  }

  async function remove(feed: CalendarFeed) {
    setPending(feed.id);
    setError("");
    setNotice("");
    const response = await apiRequest(`/api/team/calendar-feeds/${encodeURIComponent(feed.id)}`, { method: "DELETE" });
    if (response?.ok) {
      const body = await response.json().catch(() => null);
      const removed = typeof body?.removedMatches === "number" ? body.removedMatches : 0;
      setFeeds((current) => current.filter((item) => item.id !== feed.id));
      setNotice(removed > 0 ? `« ${feed.name} » supprimé avec ${plural(removed, "match")} à venir.` : `« ${feed.name} » supprimé.`);
    } else {
      setError(await errorOf(response, "Le calendrier n’a pas pu être supprimé."));
    }
    setPending(null);
  }

  function confirmRemove(feed: CalendarFeed) {
    const message =
      feed.upcomingMatchCount > 0
        ? `Ses ${plural(feed.upcomingMatchCount, "match")} à venir seront aussi supprimés. Les matchs déjà joués sont gardés.`
        : "Aucun match à venir n’est concerné.";
    Alert.alert(`Supprimer « ${feed.name} » ?`, message, [
      { text: "Annuler", style: "cancel" },
      { text: "Supprimer", style: "destructive", onPress: () => void remove(feed) },
    ]);
  }

  return (
    <View style={styles.feedCard}>
      <Text style={styles.feedLabel}>Calendriers abonnés</Text>
      <Text style={styles.feedHint}>
        Colle le lien d’un calendrier (.ics ou webcal://, ex. calendrier FFF de l’équipe) : ses matchs sont ajoutés et mis à jour automatiquement. Supprimer un
        calendrier retire aussi ses matchs à venir.
      </Text>
      {feeds.length === 0 ? <Text style={styles.feedMeta}>Aucun calendrier pour l’instant.</Text> : null}
      {feeds.map((feed) => (
        <View key={feed.id} style={styles.feedRow}>
          <View style={styles.feedRowText}>
            <Text numberOfLines={1} style={styles.feedName}>
              {feed.name}
            </Text>
            <Text style={styles.feedMeta}>
              Ajouté le {feedDateFormat.format(new Date(feed.createdAt))}
              {feed.lastError ? "" : ` · ${plural(feed.upcomingMatchCount, "match")} à venir`}
            </Text>
            {feed.lastError ? <Text style={styles.feedRowError}>Dernière synchro en échec : {feed.lastError}</Text> : null}
          </View>
          <TouchableOpacity
            accessibilityLabel={`Supprimer ${feed.name}`}
            accessibilityRole="button"
            disabled={busy}
            onPress={() => confirmRemove(feed)}
            style={[styles.iconButton, busy && styles.disabled]}
          >
            {pending === feed.id ? <ActivityIndicator color={colors.danger} /> : <TrashIcon color={colors.danger} />}
          </TouchableOpacity>
        </View>
      ))}
      <View style={styles.addRow}>
        <TextInput
          accessibilityLabel="Lien du calendrier"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
          keyboardType="url"
          onChangeText={setInput}
          onSubmitEditing={() => void add()}
          placeholder="Lien webcal:// ou .ics"
          returnKeyType="done"
          style={styles.input}
          value={input}
        />
        <TouchableOpacity
          accessibilityLabel="Importer le calendrier"
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || !input.trim(), busy: pending === "adding" }}
          disabled={busy || !input.trim()}
          onPress={() => void add()}
          style={[styles.addButton, (busy || !input.trim()) && styles.disabled]}
        >
          {pending === "adding" ? <ActivityIndicator color={colors.primaryInk} /> : <Text style={styles.addButtonText}>Importer</Text>}
        </TouchableOpacity>
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.fieldError}>
          {error}
        </Text>
      ) : notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.feedMeta}>
          {notice}
        </Text>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingBottom: 50 },
    step: { fontSize: 12, fontWeight: "800", color: colors.primary, letterSpacing: 1.1 },
    title: { fontSize: 30, color: colors.ink, marginTop: 10, fontFamily: fonts.display, textTransform: "uppercase" },
    body: { fontSize: 13, lineHeight: 20, color: colors.muted, marginTop: 8 },
    teamCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      marginTop: 16,
      padding: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.primaryDark,
      backgroundColor: colors.primarySoft,
    },
    crest: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: colors.paper,
    },
    crestText: { color: colors.primary, fontSize: 16, fontWeight: "900" },
    teamName: { color: colors.ink, fontSize: 17, fontWeight: "900" },
    teamSummary: { fontSize: 12, color: colors.muted, marginTop: 3 },
    statsLink: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: spacing.md,
      padding: spacing.md,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    statsLinkText: { color: colors.primary, fontSize: 13, fontWeight: "800" },
    groupTitle: { fontSize: 15, fontWeight: "900", color: colors.ink, marginTop: 22, marginBottom: 2 },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.paper,
    },
    avatarText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
    rowPosition: { fontSize: 12, color: colors.muted, marginTop: 2 },
    lineupHint: { color: colors.muted, fontSize: 12.5, lineHeight: 18 },
    tutorRequest: { alignSelf: "flex-start", marginTop: 3, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: "#ef4444" },
    tutorRequestText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
    jersey: { color: colors.muted, opacity: 0.6, fontSize: 26, fontWeight: "900", fontStyle: "italic", marginRight: 4 },
    feedCard: {
      marginTop: 12,
      padding: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      gap: 6,
    },
    feedLabel: { fontSize: 13, fontWeight: "800", color: colors.ink },
    feedHint: { fontSize: 12, color: colors.muted, lineHeight: 16 },
    feedRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.line },
    feedRowText: { flex: 1, gap: 2 },
    feedName: { fontSize: 14, fontWeight: "800", color: colors.ink },
    feedMeta: { fontSize: 12, color: colors.muted },
    feedRowError: { fontSize: 12, color: colors.danger },
    disabled: { opacity: 0.5 },
    noTeamLink: { marginTop: 12, padding: 12, backgroundColor: colors.primarySoft, borderRadius: radii.sm },
    noTeamText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
    label: { fontSize: 12, fontWeight: "800", color: colors.ink, marginTop: 24, marginBottom: 9 },
    addRow: { flexDirection: "row", gap: 9 },
    // minWidth: 0 -- sans lui, les deux champs ne rétrécissent pas et poussent « Ajouter » hors de l’écran.
    input: {
      flex: 1,
      minWidth: 0,
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radii.sm,
      padding: 12,
      color: colors.ink,
    },
    addButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 18, backgroundColor: colors.primary, borderRadius: radii.sm },
    addButtonText: { color: colors.primaryInk, fontSize: 12, fontWeight: "800" },
    fieldError: { color: colors.danger, fontSize: 12, marginTop: 6 },
    row: {
      marginTop: 10,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    rowNameLink: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
    rowName: { fontSize: 13, fontWeight: "800", color: colors.ink },
    rowInput: {
      flex: 1,
      minWidth: 120,
      backgroundColor: colors.paper,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radii.sm,
      padding: 9,
      color: colors.ink,
    },
    rowActions: { flexDirection: "row", gap: 12 },
    rowButton: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 12,
      backgroundColor: colors.paper,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radii.sm,
    },
    rowButtonText: { fontSize: 13, fontWeight: "800", color: colors.ink },
    iconButton: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.paper,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radii.sm,
    },
    empty: { color: colors.muted, fontSize: 12, textAlign: "center", marginTop: 30 },
  }),
);

import type { GameFormat } from "./team";

export type AgeGroup = "U10" | "U11" | "U12" | "U13";

export type { DevelopmentTheme } from "./themes";
import type { DevelopmentTheme } from "./themes";
export { developmentThemes } from "./themes";

export interface WeeklyFocus {
  id: string;
  label: string;
  theme: DevelopmentTheme;
  progress: number;
  sessionsCompleted: number;
  sessionsTotal: number;
}

export const demoTeam = {
  name: "FC Horizon",
  ageGroup: "U11" as AgeGroup,
  gameFormat: 8 as GameFormat,
  playerCount: 14,
};

export const demoFocus: WeeklyFocus = {
  id: "focus-1",
  label: "Créer des solutions autour du porteur",
  theme: "Progresser ensemble",
  progress: 62,
  sessionsCompleted: 3,
  sessionsTotal: 5,
};

export { suggestAdjustment } from "./progression";
export type { ObservationSummary } from "./progression";
export { suggestAdjustmentFromObservation } from "./adjustment";
export type { AdjustmentAction, AdjustmentSuggestion } from "./adjustment";
export { buildSeasonCalendar, seasonLabel, seasonStartDate, seasonStartYear } from "./season";
export type { SeasonCalendar, SeasonEvent, SeasonEventInput, SeasonEventType, SeasonMonth } from "./season";
export {
  isPersonalActivityId,
  parseExerciseText,
  personalActivityPrefix,
  personalExerciseMaxPerEducator,
  personalExerciseToActivity,
  validatePersonalExercise,
} from "./personal-exercise";
export type { ImportedExerciseText, PersonalExercise, PersonalExerciseInput } from "./personal-exercise";
export { currentCycleWeek, firstFreeCycleSlot, rehydrateTrainingSession, suggestedMeetingAt, trainingCycleWeekCount } from "./training-calendar";
export type { SavedTrainingSession } from "./training-calendar";
export {
  ageGroups,
  calendarFeedUrlMaxLength,
  createTeamProfile,
  gameFormats,
  normalizeCalendarFeedUrl,
  sortTrainingDays,
  teamLogoMaxLength,
  validateCalendarFeedUrl,
  validateTeamLogo,
  validateTeamProfile,
} from "./team";
export type { GameFormat, TeamProfile, TeamProfileErrors, TrainingDay } from "./team";
export { diagnosticCriteria, summarizeDiagnostic } from "./diagnostic";
export type { DiagnosticCriterion, DiagnosticScores, DiagnosticSummary } from "./diagnostic";
export { buildDevelopmentPlan } from "./development-plan";
export type { DevelopmentPlan, DevelopmentWeek } from "./development-plan";
export {
  adjustBlockDuration,
  canReplaceSessionActivity,
  canValidateSession,
  findTrainingActivity,
  explainTrainingSession,
  generateTrainingSession,
  replaceBlockActivity,
  getSessionDuration,
  moveSessionBlock,
  replaceSessionActivity,
  trainingActivityCatalogue,
} from "./training-session";
export type {
  DiagramArrow,
  DiagramToken,
  DiagramTokenRole,
  DiagramZone,
  TacticalDiagram,
  TrainingActivity,
  TrainingBlock,
  TrainingBlockKind,
  TrainingSession,
} from "./training-session";
export { canCompleteObservation, completeObservation, createObservationDraft, rateObservation, setObservationNote, togglePlayerSignal } from "./observation";
export type {
  ObservationDraft,
  ObservationEventType,
  ObservationLevel,
  ObservationRating,
  ObservationReport,
  ObservationReportRating,
  ObservationReportSummary,
  ObservationSummaryRating,
  PlayerReference,
  PlayerSignal,
  PlayerSignalKind,
} from "./observation";
export {
  addSubstitute,
  assignPlayerToSlot,
  canFinalizeMatchPlan,
  changeFormation,
  transferLineup,
  clearSlot,
  createMatchPlan,
  defaultFormationId,
  formationSlots,
  clampToPitch,
  hasFreePositions,
  isLineupComplete,
  lineupPosition,
  listFormations,
  maxSubstitutes,
  moveOnPitch,
  parseLineupAssignment,
  pitchSize,
  removeSubstitute,
  resetPositions,
  setCaptain,
  validateMatchPlan,
} from "./match";
export {
  ballFrame,
  buildDiagramAnimation,
  defaultStepSeconds,
  diagramAnimationStepCount,
  stepFootprints,
  stepMovement,
  stepPose,
  diagramTargets,
  exerciseScenario,
  targetGeometry,
} from "./diagram-animation";
export type {
  AnimatedExercise,
  AnimationBall,
  AnimationBallKind,
  AnimationPoint,
  AnimationStep,
  BallFrame,
  DiagramTarget,
  DiagramTargetKind,
  ExerciseScenario,
  TargetGeometry,
} from "./diagram-animation";
export { fixtureFromTitle, calendarEventEndTime, parseCalendarFile, parseCalendarName } from "./calendar-import";
export type { CalendarEvent, ImportedFixture } from "./calendar-import";
export { analyzeMatchup } from "./tactical-analysis";
export type { LineBalance, MatchupAnalysis, MatchupLine } from "./tactical-analysis";
export { buildSeasonPlan } from "./season-plan";
export type { SeasonPlanCycle } from "./season-plan";
export { allFormationIds, playStyleNote, playStyles } from "./coach-style";
export type { PlayStyle } from "./coach-style";
export { matchResultMaxGoals, playerSeasonTotals, validateMatchResult } from "./match-result";
export type { MatchPlayerStat, MatchResult, PlayerSeasonTotals } from "./match-result";
export type { Formation, LineupRole, MatchLineupAssignment, MatchLineupSlot, MatchPlan, MatchPlanErrors, MatchStatus, MatchVenue, PitchPoint } from "./match";
export {
  buildPlayerEvaluationSeasons,
  createEmptyPlayerEvaluationScores,
  isPlayerEvaluationAspect,
  playerEvaluationAspectLabels,
  playerEvaluationAspects,
  playerOverallScore,
  ratedAspects,
  playerEvaluationMaxPerSeason,
  playerEvaluationMaxScore,
  playerEvaluationMinScore,
  playerEvaluationScaleHeader,
  playerEvaluationScaleHeaders,
  validatePlayerEvaluationScores,
} from "./player-evaluation";
export type { PlayerEvaluationAspect, PlayerEvaluationScores, PlayerEvaluationSeason } from "./player-evaluation";
export {
  evaluationEntryAspects,
  isObservationGridAspect,
  observationGridAdvice,
  observationGridAnswers,
  observationGridAspects,
  observationGridMaxAnswer,
  observationGrids,
  observationGridScore,
} from "./observation-grid";
export type { ObservationGridAspect } from "./observation-grid";
export {
  applyVisionRatings,
  isVisionAspect,
  isVisionTests,
  readVisionAnswer,
  restoreManualScores,
  visionAspects,
  visionChoiceHint,
  visionOriginLabel,
  visionRatings,
  withoutVisionTest,
} from "./vision-rating";
export type { VisionAspect, VisionEntry, VisionRatings, VisionRatingsAnswer, VisionTests } from "./vision-rating";
export { isValidJerseyNumber, playerAspectCodes, playerFeet, playerPositionCodes, playerPositions } from "./player-profile";
export type { PlayerFoot, PlayerPosition } from "./player-profile";
export { validateTournament } from "./tournament";
export type { TournamentErrors, TournamentInput } from "./tournament";
export { validatePlateau } from "./plateau";
export {
  eventTimeRangeLabel,
  meetingOffsetChoices,
  meetingOffsetLabel,
  meetingOffsetMaxMinutes,
  normalizeTimeOfDay,
  timeBefore,
  validateEventTimes,
} from "./event-time";
export type { EventTimeErrors } from "./event-time";
export type { PlateauErrors, PlateauInput } from "./plateau";
export {
  attendanceStatuses,
  attendanceStatusCodes,
  attendanceStatusLabels,
  attendanceStatusOf,
  buildAttendanceEntries,
  createAttendanceEntry,
  maxAttendanceCommentLength,
  mergeAttendance,
  summarizeAttendance,
} from "./attendance";
export type { AttendanceEntry, AttendanceStatus, AttendanceSummary, AttendanceUpdate } from "./attendance";
export {
  attendanceDefaultOptions,
  convocationDue,
  convocationLeadOptions,
  convocationSendDate,
  isAttendanceDefault,
  isValidLeadDays,
  playersWithoutResponse,
  summarizeTrainingResponses,
} from "./training-convocation";
export type { AttendanceDefault, ResponsePlayer, TrainingConvocationSettings, TrainingResponses } from "./training-convocation";
export { concernedPlayers, isConcerned, parsePlayerSelection } from "./concerned-players";
export { isPastMatch, matchesInScope, matchScopeLabels } from "./match-scope";
export { isPastSeasonSlot, isPastSession, seasonSessionStatus, seasonSessionStatusLabels, sessionScopeLabels, sessionsInScope } from "./session-scope";
export type { SeasonSessionStatus, SessionScope } from "./session-scope";
export type { MatchScope } from "./match-scope";
export {
  createMatchClock,
  defaultMatchClockSettings,
  endMatchPeriod,
  formatClock as formatMatchClock,
  isPeriodOver,
  isValidMatchClockSettings,
  matchClockMinutesRange,
  matchPlayedSeconds,
  pauseMatchClock,
  periodElapsed,
  readMatchClock,
  resetMatchClock,
  startMatchClock,
} from "./match-clock";
export type { MatchClock, MatchClockReading, MatchClockSettings, MatchClockStatus } from "./match-clock";
export { defaultTrainingTime, parseTrainingSchedule, keepScheduleSettings, scheduleForSlot, scheduleSettingsLabel } from "./training-schedule";
export type { TrainingSlotSchedule } from "./training-schedule";
export { nextSeasonSlot, seasonCycleAsPlan, seasonCycleAt, seasonCycleLength, seasonCycles, seasonSlotColor, themeColors } from "./season-cycle";
export type { SeasonCycle, SeasonCycleWeek } from "./season-cycle";
export type { PlayerSelection } from "./concerned-players";
export { messageMaxLength, validateMessageText } from "./message";
export type { Message, MessageAuthorRole } from "./message";
export { buildTeamStatsReport, pluralize } from "./team-stats-report";
export type { AttendanceStats, TeamStats } from "./team-stats-report";
export { convocationFeedback } from "./convocation";

export type {
  FieldMarks,
  GamePhase,
  ProgramSessionPlan,
  ProgramSituation,
  ProgramSubTheme,
  ProgramSubThemeInfo,
  SeasonOptions,
  SeasonSlot,
  SeasonWeek,
  SituationKind,
  SituationLayout,
} from "./season-program";
export {
  buildPrioritizedSeason,
  buildSituationDiagram,
  findProgramSession,
  activityCategoryLabels,
  activityCategoryOf,
  guidedSeasonCycle,
  isActivityForBand,
  majorShare,
  maxSeasonPriorities,
  programBandLabels,
  programBandOf,
  programBandOfSession,
  programPrinciples,
  programSessionLabelNumber,
  programSessionPlan,
  programSource,
  programSubThemeIds,
  programSubThemes,
  programValues,
  seasonWeekCount,
  situationKindLabels,
  situationMinutes,
  situationToActivity,
  subThemesOf,
  mondayOf,
  seasonSlotDate,
  seasonSlotDateLabel,
  seasonThemeCounts,
  seasonWeekAt,
  suggestSeasonPriorities,
  validateSeasonPriorities,
} from "./season-program";
export type { ActivityCategory, ProgramBand } from "./season-program";
export type { ProgramSessionDefinition } from "./program-sessions";
export { programSessions } from "./program-sessions";
export { programSessionsU12 } from "./program-sessions-u12";
export { findProgramSituation, programSituations } from "./program-situations";
export { programSituationsU12, sharedProgramSituationIds } from "./program-situations-u12";
export type { FieldState, FieldStep } from "./field-timer";
export {
  clock as fieldClock,
  fieldSteps,
  goTo as goToFieldStep,
  next as nextFieldStep,
  score as scoreField,
  startField,
  tick as tickField,
  toggle as toggleField,
} from "./field-timer";
export {
  defaultNotificationPreferences,
  hiddenNotificationText,
  isPushEnabled,
  notificationCategories,
  notificationCategoryLabels,
  parseNotificationPreferences,
  pushText,
} from "./notification-preferences";
export type { NotificationCategory, NotificationPreferences } from "./notification-preferences";
export { convocationReminders, convocationRemindersMax, convocationReminderTitle, convocationTitle, eventKindLabel } from "./convocation-reminders";
export type { ConvocationReminder, ReminderEvent } from "./convocation-reminders";
export {
  competitionGamesMax,
  competitionOpponentMaxLength,
  competitionRecord,
  competitionRecordLabel,
  playerCompetitionGames,
  playerMatchGames,
  parseCompetitionGames,
  validateCompetitionGames,
} from "./competition-games";
export type { CompetitionGame, CompetitionRecord, PlayerCompetitionGame } from "./competition-games";
export { nextEvent, nextEventKindLabels } from "./next-event";
export {
  changeCompetitionFormation,
  emptyCompetitionLineup,
  lineupFromTemplate,
  parseCompetitionLineup,
  restrictLineupToPlayers,
  teamLineupMaxSubstitutes,
  validateCompetitionLineup,
} from "./competition-lineup";
export type { CompetitionLineup } from "./competition-lineup";
export type { NextEventCandidate, NextEventKind } from "./next-event";
export {
  billingAccess,
  billingCycleLabels,
  billingCycles,
  billingItemLabels,
  billingItemOfLookupKey,
  billingLines,
  billingPriceLookupKey,
  billingPrices,
  appStoreStatus,
  billingReminderDue,
  billingTotal,
  parseBillingCycle,
  trialDays,
  trialEndOf,
} from "./billing";
export type { BillingAccess, BillingCycle, BillingItem, BillingLine, BillingReminder, BillingReminderKind } from "./billing";
export { activityKindLabel, skillActivities, skillFocusLabels } from "./skill-activities";
export type { SkillFocus } from "./skill-activities";
export { courseColors, courseShapes } from "./skill-course";
export type { CourseShape, SkillCourse, TokenPose } from "./skill-course";
export {
  addSkillBlock,
  applyScheduleToBlocks,
  isSessionDuration,
  isSessionRoutine,
  removeSkillBlock,
  routineBlocks,
  routineDurations,
  routineFocuses,
  routineFocusLabels,
  seasonSessionBlocks,
  sessionDurationError,
  sessionDurations,
  sessionSkillActivities,
  setSessionDuration,
  skillActivitiesFor,
} from "./session-routine";
export type { PlannedBlock, RoutineFocus, SeasonSessionBlock, SessionRoutine } from "./session-routine";
export { diagramColors, diagramTurf, pitchColors, pitchPaths, pitchView, projectPitch, unprojectPitch } from "./pitch-view";
export { createSnackbarStore, snackbarColors, snackbarDurationsMs, snackbarKindOf } from "./snackbar";
export type { SnackbarKind, SnackbarMessage, SnackbarStore } from "./snackbar";

import {
  attendanceStatusLabels,
  attendanceStatusOf,
  convocationReminderTitle,
  convocationTitle,
  eventKindLabel,
  isPushEnabled,
  parseNotificationPreferences,
  pushText,
  type AttendanceEntry,
  type NotificationPreferences,
} from "@evolyfoot/domain";
import { ValidationError } from "./errors";
import type {
  MessageRepository,
  MessageTopic,
  NotificationInput,
  NotificationKind,
  NotificationPreferenceRepository,
  NotificationRecord,
  NotificationRepository,
  PersistedMessage,
  PushDeviceRepository,
} from "./repositories";

// Envoi des push (service Expo côté web) : jamais bloquant, une notification reste visible dans
// l'app même si le téléphone n'a pas pu être prévenu.
export interface PushSender {
  send(messages: Array<{ token: string; title: string; body: string; link: string; badge: number; sound: boolean }>): Promise<{ invalidTokens: string[] }>;
}

export interface FollowRequestNotice {
  educatorId: string;
  playerId: string;
  playerName: string;
  accountName: string;
}

export interface ConvocationReplyNotice {
  educatorId: string;
  // Réponse précédente du joueur, s'il en avait une : la même réponse envoyée deux fois ne prévient qu'une fois.
  previous?: AttendanceEntry | undefined;
  reply: AttendanceEntry;
  // « Match contre US Vallée, Samedi 12 septembre · 14:15 »
  event: string;
  // Fiche web de l'événement, traduite en écran par l'appli Coach.
  link: string;
}

export type ConvocationReplyListener = (notice: ConvocationReplyNotice) => Promise<void>;

// Le titre précise l'événement : « Match : présent ou absent ? », « Entraînement annulé ».
const topicTitles: Record<MessageTopic, (text: string) => string> = {
  convocation: convocationTitle,
  "convocation-reminder": convocationReminderTitle,
  cancellation: (text) => `${eventKindLabel(text) ?? "Événement"} annulé`,
};

// Le titre demande déjà la réponse : le corps ne garde que l'événement, la date et le lieu.
function topicBody(text: string): string {
  const body = text
    .replace(/^(Rappel — )?(Convocation|Annulation) : /, "")
    .replace(/ Merci de répondre présent ou absent dans l'appli\.$/, "")
    .trim();
  return body.charAt(0).toUpperCase() + body.slice(1);
}

const bodyMaxLength = 140;

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > bodyMaxLength ? `${flat.slice(0, bodyMaxLength - 1)}…` : flat;
}

export class NotificationService {
  constructor(
    private readonly notificationRepository: NotificationRepository,
    private readonly pushDeviceRepository?: PushDeviceRepository,
    private readonly pushSender?: PushSender,
    private readonly log: (error: unknown) => void = () => undefined,
    private readonly preferenceRepository?: NotificationPreferenceRepository,
  ) {}

  // Un message dans un fil coach-joueur (messagerie ou convocation) prévient l'autre côté.
  async onMessage(message: Pick<PersistedMessage, "educatorId" | "playerId" | "authorRole" | "authorName" | "text">, topic?: MessageTopic): Promise<void> {
    if (message.authorRole === "player") {
      const recipients = await this.notificationRepository.coachRecipients(message.educatorId);
      await this.notify(
        recipients.map((recipientId) => ({
          recipientId,
          kind: "message" as const,
          title: `Message de ${message.authorName}`,
          body: excerpt(message.text),
          // Ouvre directement le fil de ce joueur dans la messagerie du coach.
          link: `/messagerie?joueur=${message.playerId}`,
          threadPlayerId: message.playerId,
        })),
      );
      return;
    }
    const accounts = await this.notificationRepository.playerAccountIds(message.playerId);
    if (accounts.length > 0) {
      await this.notify(
        accounts.map((recipientId) => ({
          recipientId,
          kind: "message" as const,
          title: topic ? topicTitles[topic](message.text) : `Message de ${message.authorName}`,
          body: excerpt(topic ? topicBody(message.text) : message.text),
          // L’enfant concerné : un compte qui suit plusieurs enfants ouvre la bonne discussion. Une
          // convocation ouvre le calendrier, là où se donne la réponse.
          link: `/joueur/${topic ? "calendrier" : "messages"}?enfant=${message.playerId}`,
          threadPlayerId: message.playerId,
        })),
      );
    }
  }

  // Un compte demande à suivre un joueur par le lien d'invitation : l'éducateur doit l'accepter.
  async onFollowRequest(request: FollowRequestNotice): Promise<void> {
    const recipients = await this.notificationRepository.coachRecipients(request.educatorId);
    await this.notify(
      recipients.map((recipientId) => ({
        recipientId,
        kind: "tutor-request" as const,
        title: `Demande d’accès à ${request.playerName}`,
        body: `${request.accountName} veut suivre ${request.playerName} : accepte ou refuse sa demande.`,
        link: `/equipe/${request.playerId}`,
      })),
    );
  }

  // Un joueur ou son parent répond à une convocation : le coach et ses adjoints sont prévenus.
  async onConvocationReply({ educatorId, previous, reply, event, link }: ConvocationReplyNotice): Promise<void> {
    const status = attendanceStatusOf(reply);
    const comment = reply.comment?.trim() ?? "";
    // « Présent par défaut » n'est pas une réponse du joueur : sa confirmation prévient bien le coach.
    if (previous && !previous.byDefault && attendanceStatusOf(previous) === status && (previous.comment?.trim() ?? "") === comment) return;
    const recipients = await this.notificationRepository.coachRecipients(educatorId);
    const kind = eventKindLabel(event);
    await this.notify(
      recipients.map((recipientId) => ({
        recipientId,
        kind: "convocation-reply" as const,
        title: `${kind ? `${kind} — ` : ""}${reply.playerName} : ${attendanceStatusLabels[status].toLowerCase()}`,
        body: excerpt(comment ? `${event} — ${comment}` : event),
        link,
      })),
    );
  }

  async onEvaluation(playerId: string): Promise<void> {
    const accounts = await this.notificationRepository.playerAccountIds(playerId);
    if (accounts.length > 0) {
      await this.notify(
        accounts.map((recipientId) => ({
          recipientId,
          kind: "evaluation" as const,
          title: "Nouvelle évaluation",
          body: "Ton coach a ajouté une évaluation. Regarde ta progression !",
          link: "/joueur",
        })),
      );
    }
  }

  async list(
    recipientId: string,
  ): Promise<{ notifications: NotificationRecord[]; unreadCount: number; unreadMessages: number; pendingTutorPlayerIds: string[] }> {
    const [notifications, unreadCount, unreadMessages, pendingTutorPlayerIds] = await Promise.all([
      this.notificationRepository.list(recipientId, 30),
      this.notificationRepository.countUnread(recipientId),
      this.notificationRepository.countUnread(recipientId, "message"),
      this.notificationRepository.pendingFollowRequestPlayerIds(recipientId),
    ]);
    return { notifications, unreadCount, unreadMessages, pendingTutorPlayerIds };
  }

  async markRead(recipientId: string, filter: { ids?: string[]; threadPlayerId?: string; kind?: NotificationKind }): Promise<void> {
    if (filter.ids && !filter.ids.every((id) => typeof id === "string")) {
      throw new ValidationError("Notifications invalides.");
    }
    return this.notificationRepository.markRead(recipientId, filter);
  }

  async preferences(educatorId: string): Promise<NotificationPreferences> {
    return parseNotificationPreferences(await this.preferenceRepository?.get(educatorId));
  }

  async savePreferences(educatorId: string, value: unknown): Promise<NotificationPreferences> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw new ValidationError("Réglages invalides.");
    if (!this.preferenceRepository) throw new ValidationError("Réglages indisponibles.");
    const preferences = parseNotificationPreferences(value);
    await this.preferenceRepository.save(educatorId, preferences);
    return preferences;
  }

  async registerDevice(educatorId: string, token: unknown, platform: unknown): Promise<void> {
    if (typeof token !== "string" || !/^Expo(nent)?PushToken\[.+\]$/.test(token) || (platform !== "ios" && platform !== "android")) {
      throw new ValidationError("Téléphone invalide.");
    }
    if (!this.pushDeviceRepository) throw new ValidationError("Notifications push indisponibles.");
    return this.pushDeviceRepository.register(educatorId, token, platform);
  }

  async unregisterDevice(educatorId: string, token: unknown): Promise<void> {
    if (typeof token === "string" && this.pushDeviceRepository) await this.pushDeviceRepository.unregister(educatorId, token);
  }

  private async notify(inputs: NotificationInput[]): Promise<void> {
    if (inputs.length === 0) return;
    await this.notificationRepository.createMany(inputs);
    if (!this.pushDeviceRepository || !this.pushSender) return;
    try {
      const recipients = [...new Set(inputs.map((input) => input.recipientId))];
      const [devices, badges, stored] = await Promise.all([
        this.pushDeviceRepository.tokensFor(recipients),
        Promise.all(recipients.map(async (id) => [id, await this.notificationRepository.countUnread(id)] as const)),
        this.preferenceRepository?.getMany(recipients) ?? new Map<string, unknown>(),
      ]);
      const badgeOf = new Map(badges);
      const preferencesOf = (id: string) => parseNotificationPreferences(stored.get(id));
      const messages = devices.flatMap((device) =>
        inputs
          .filter((input) => input.recipientId === device.educatorId && isPushEnabled(preferencesOf(device.educatorId), input.kind))
          .map((input) => {
            const preferences = preferencesOf(device.educatorId);
            return {
              token: device.token,
              ...pushText(preferences, input),
              link: input.link,
              badge: badgeOf.get(device.educatorId) ?? 0,
              sound: preferences.sound,
            };
          }),
      );
      if (messages.length === 0) return;
      const { invalidTokens } = await this.pushSender.send(messages);
      if (invalidTokens.length > 0) await this.pushDeviceRepository.removeTokens(invalidTokens);
    } catch (error) {
      this.log(error);
    }
  }
}

// Branche les notifications sur l'écriture des messages : messagerie et convocations passent toutes
// deux par MessageRepository.create. Une notification qui échoue n'empêche jamais le message.
export class NotifyingMessageRepository implements MessageRepository {
  constructor(
    private readonly inner: MessageRepository,
    private readonly notifications: NotificationService,
    private readonly log: (error: unknown) => void = () => undefined,
  ) {}

  listByPlayer(educatorId: string, playerId: string): Promise<PersistedMessage[]> {
    return this.inner.listByPlayer(educatorId, playerId);
  }

  async create(input: Parameters<MessageRepository["create"]>[0]): Promise<PersistedMessage> {
    const message = await this.inner.create(input);
    await this.notifications.onMessage(message, input.topic).catch(this.log);
    return message;
  }
}

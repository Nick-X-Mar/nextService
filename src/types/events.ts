/**
 * Event names tracked in the EventLogs DynamoDB table for the customer
 * journey funnel + analytics dashboard (admin app reads from same table).
 *
 * Naming convention: snake_case, past tense, no PII in the name itself.
 * Add a new entry here BEFORE you call logEvent with it so the type system
 * keeps the catalogue honest.
 */
export const EventName = {
  // Phase A — Registration & Onboarding
  ClientRegistered: 'client_registered',
  ClientLogin: 'client_login',
  GarageRegistered: 'garage_registered',
  GarageLogin: 'garage_login',
  GarageLoginPendingValidation: 'garage_login_pending_validation',
  GarageValidated: 'garage_validated',
  GarageEditedByAdmin: 'garage_edited_by_admin',
  GarageCommissionRateChanged: 'garage_commission_rate_changed',
  CommissionOutcomeReviewed: 'commission_outcome_reviewed',
  GuestRegisteredFromRequest: 'guest_registered_from_request',
  GuestMergeRequested: 'guest_merge_requested',
  GuestMergedIntoAccount: 'guest_merged_into_account',

  // Phase A+ — Form funnel (client-side, tracked via /api/track, counted per
  // daily visitor — see src/utils/visitorKey.ts)
  VisitStarted: 'visit_started',
  CategorySelected: 'category_selected',
  CarDetailsStarted: 'car_details_started',
  CarDetailsCompleted: 'car_details_completed',
  CarSpecsStarted: 'car_specs_started',
  /** A field of the request form first holds a usable value — see useFieldTracking. */
  FormFieldFilled: 'form_field_filled',

  // Phase B — Request creation (client side)
  ServiceRequestSubmitted: 'service_request_submitted',
  DamagePhotosUploaded: 'damage_photos_uploaded',
  ClientAvailabilityDatesSubmitted: 'client_availability_dates_submitted',
  RequestDetailsChanged: 'request_details_changed',

  // Phase C — Discovery & engagement (garage side)
  GarageViewedAvailableRequests: 'garage_viewed_available_requests',
  ChatMessageSent: 'chat_message_sent',

  // Phase D — Offer lifecycle
  OfferCreated: 'offer_created',
  OfferUpdated: 'offer_updated',
  OfferClientAvailabilityProposed: 'offer_client_availability_proposed',
  OfferAccepted: 'offer_accepted',
  OfferRejected: 'offer_rejected',
  GarageDeclinedRequest: 'garage_declined_request',

  // Phase E — Appointment & completion
  AppointmentScheduled: 'appointment_scheduled',
  ServiceCompleted: 'service_completed',
  ServiceCancelled: 'service_cancelled',
  AppointmentCancelled: 'appointment_cancelled',

  // Phase E+ — Payments
  PaymentInitiated: 'payment_initiated',
  PaymentSucceeded: 'payment_succeeded',
  PaymentFailed: 'payment_failed',
  PaymentAbandoned: 'payment_abandoned',
  WalletCredited: 'wallet_credited',
  GarageSettlementDeclared: 'garage_settlement_declared',
  GarageSettlementReviewed: 'garage_settlement_reviewed',

  // Phase F — Account recovery
  PasswordResetRequested: 'password_reset_requested',
  PasswordResetCompleted: 'password_reset_completed',

  // Phase G — Account lifecycle
  AccountDeleted: 'account_deleted',
  AccountDataExported: 'account_data_exported',

  // Phase H — Sensitive data access (audit log for GDPR)
  // Fired when one user views the personal data of another. Used to
  // satisfy the GDPR right of access ("who saw my data?") and to detect
  // garages that scrape contact info without making real offers.
  GarageViewedRequestDetails: 'garage_viewed_request_details',
  GarageViewedClientContact: 'garage_viewed_client_contact',
  ClientViewedGarageProfile: 'client_viewed_garage_profile',

  // Phase H+ — SMS (src/utils/smsService.ts): one row per attempt, with
  // metadata { kind, outcome, reason?, errorType?, smsId?, parts? } and never
  // the number. BulkGate's word on whether it arrived is a row of its own,
  // joined on smsId (api/webhooks/bulkgate).
  SmsSent: 'sms_sent',
  SmsDeliveryReported: 'sms_delivery_reported',
  SmsCreditDropped: 'sms_credit_dropped',

  // Phase I — Admin tools
  // Fired when an admin sends a test email to verify the SES events
  // pipeline end-to-end. Used by the admin dashboard's diagnostic poll
  // so the lifecycle of test sends can be inspected without polluting
  // real-user analytics.
  AdminTestEmail: 'admin_test_email'
} as const

export type EventNameValue = typeof EventName[keyof typeof EventName]

export type ActorType = 'client' | 'garage' | 'system' | 'admin'

export interface LogEventInput {
  eventName: EventNameValue
  actorType: ActorType
  actorId?: string
  clientId?: string
  garageId?: string
  requestId?: string
  offerId?: string
  /** Daily visitor key (src/utils/visitorKey.ts) — what the request-form funnel counts. */
  visitId?: string
  metadata?: Record<string, unknown>
  source?: string
}

export interface EventLogRecord extends LogEventInput {
  eventId: string
  timestamp: string
}

/**
 * Email template names. Each one has an entry in the catalog
 * (src/lib/email-templates/catalog.ts), which holds its copy and its link.
 * NewRequestForGarages, CompletionPromptGarage and OfferReminderClient are sent
 * by the Lambdas in infra/lambdas/, never by the app.
 */
export const EmailTemplate = {
  WelcomeGarage: 'welcome_garage',
  GarageActivated: 'garage_activated',
  RequestConfirmation: 'request_confirmation',
  NewOfferReceived: 'new_offer_received',
  OfferAcceptedGarage: 'offer_accepted_garage',
  AppointmentConfirmationClient: 'appointment_confirmation_client',
  NewChatMessage: 'new_chat_message',
  AdminNewGarageValidation: 'admin_new_garage_validation',
  AdminNewRequest: 'admin_new_request',
  AdminSmsCredit: 'admin_sms_credit',
  PasswordReset: 'password_reset',
  PaymentConfirmationClient: 'payment_confirmation_client',
  CancellationConfirmationClient: 'cancellation_confirmation_client',
  CancellationNotificationGarage: 'cancellation_notification_garage',
  AccountMergeConfirmation: 'account_merge_confirmation',
  NewRequestForGarages: 'new_request_for_garages',
  CompletionPromptGarage: 'completion_prompt_garage',
  OfferReminderClient: 'offer_reminder_client',
  RequestDetailsChanged: 'request_details_changed'
} as const

export type EmailTemplateName = typeof EmailTemplate[keyof typeof EmailTemplate]

export type EmailStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'bounced'
  | 'complained'
  | 'opened'
  | 'clicked'
  | 'failed'
  | 'skipped'

export interface EmailLogRecord {
  emailId: string
  to: string
  from: string
  templateName: EmailTemplateName
  subject: string
  bodyPreview: string
  triggerEvent: EventNameValue
  status: EmailStatus
  clientId?: string
  garageId?: string
  requestId?: string
  sesMessageId?: string
  errorMessage?: string
  sentAt: string
  deliveredAt?: string
  bouncedAt?: string
}

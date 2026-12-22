import type { ComponentType } from "react";
import { template as eventNotificationTemplate } from "./event-notification";
import { template as membershipReceiptTemplate } from "./membership-receipt";
import { template as reversalFailureAlertTemplate } from "./reversal-failure-alert";
import { template as opsJobMonitorAlertTemplate } from "./ops-job-monitor-alert";
import { template as orderReceiptTemplate } from "./order-receipt";
import { template as orderShippedTemplate } from "./order-shipped";
import { template as productReviewRequestTemplate } from "./product-review-request";
import { template as guestWelcomeTemplate } from "./guest-welcome";
import { template as wishlistBackInStockTemplate } from "./wishlist-back-in-stock";
import { template as wishlistPriceDropTemplate } from "./wishlist-price-drop";
import { template as wishlistLowStockTemplate } from "./wishlist-low-stock";
import { template as cartRecoveryTemplate } from "./cart-recovery";
import { template as paymentReminderTemplate } from "./payment-reminder";
import { template as newArrivalTemplate } from "./new-arrival";
import { template as sessionReviewHostTemplate } from "./session-review-host";
import { template as sessionReviewPlayerTemplate } from "./session-review-player";
import { template as sessionReviewHeadsupTemplate } from "./session-review-headsup";
import { template as articleAgentWeeklyTemplate } from "./article-agent-weekly";

export interface TemplateEntry {
  component: ComponentType<any>;
  subject: string | ((data: Record<string, any>) => string);
  displayName?: string;
  previewData?: Record<string, any>;
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string;
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * `event-notification` is the shared fallback used by `notifyUsers` when a
 * recipient has zero active fcm_tokens. The push and email paths are
 * mutually exclusive per event.
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  "event-notification": eventNotificationTemplate,
  "membership-receipt": membershipReceiptTemplate,
  "reversal-failure-alert": reversalFailureAlertTemplate,
  "ops-job-monitor-alert": opsJobMonitorAlertTemplate,
  "order-receipt": orderReceiptTemplate,
  "order-shipped": orderShippedTemplate,
  "product-review-request": productReviewRequestTemplate,
  "guest-welcome": guestWelcomeTemplate,
  "wishlist-back-in-stock": wishlistBackInStockTemplate,
  "wishlist-price-drop": wishlistPriceDropTemplate,
  "wishlist-low-stock": wishlistLowStockTemplate,
  "cart-recovery": cartRecoveryTemplate,
  "payment-reminder": paymentReminderTemplate,
  "new-arrival": newArrivalTemplate,
  "session-review-host": sessionReviewHostTemplate,
  "session-review-player": sessionReviewPlayerTemplate,
  "session-review-headsup": sessionReviewHeadsupTemplate,
  "article-agent-weekly": articleAgentWeeklyTemplate,
  // Host session-email templates — render through the shared
  // event-notification shell until each gets a bespoke design.
  "session-confirmation": eventNotificationTemplate,
  "session-prep": eventNotificationTemplate,
  "session-arrival": eventNotificationTemplate,
  "check-in-open": eventNotificationTemplate,
  "session-thank-you": eventNotificationTemplate,
  "host-announcement": eventNotificationTemplate,
  "ramadan-adjustment": eventNotificationTemplate,
  "session-rescheduled": eventNotificationTemplate,
  "venue-update": eventNotificationTemplate,
  "weather-alert": eventNotificationTemplate,
  "session-cancelled": eventNotificationTemplate,
};

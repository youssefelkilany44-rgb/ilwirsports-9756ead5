# Analytics Inventory (T009 / FR-034)

Inventory of every export from `src/lib/analytics-registry.ts` and every call site of `track()` across the codebase.
Classified per FR-034: preserving minimal telemetry powering onboarding and funnel diagnostics while identifying duplicates and unapproved sprawl.

## Registry Exports (`src/lib/analytics-registry.ts`)

Total registered event shapes: 18

| Event Name | Required Properties | Classification |
|---|---|---|
| `upgrade_banner_impression` | `source, current_tier` | operational/feature telemetry |
| `upgrade_banner_click` | `source, current_tier, target_tier` | operational/feature telemetry |
| `club_limit_upsell_impression` | `current_tier, limit` | operational/feature telemetry |
| `club_limit_upsell_click` | `current_tier, target_tier` | operational/feature telemetry |
| `mvp_empty_cta_click` | `(none)` | operational/feature telemetry |
| `chat_unread_help_open` | `session_id` | operational/feature telemetry |
| `chat_unread_help_close` | `session_id` | operational/feature telemetry |
| `prayer_location_saved` | `source` | operational/feature telemetry |
| `prayer_location_cleared` | `(none)` | operational/feature telemetry |
| `notification_open` | `source, type, has_url` | operational/feature telemetry |
| `requests_deeplink_open` | `source` | operational/feature telemetry |
| `payment_thread_unread_cleared` | `session_id, participant_id, count, via` | operational/feature telemetry |
| `payment_reply_retry` | `session_id, participant_id, attempt` | operational/feature telemetry |
| `prayer_context_load` | `session_id, outcome` | operational/feature telemetry |
| `prayer_context_retry` | `session_id, attempt` | operational/feature telemetry |
| `nearest_mosque_load` | `session_id, outcome` | operational/feature telemetry |
| `nearest_mosque_retry` | `session_id, attempt` | operational/feature telemetry |
| `session_validated_first_time` | `session_id, user_id` | operational/feature telemetry |

## Summary of track() Call Sites

- **Total Call Sites**: 242
- **Distinct Event Names**: 184
- **Onboarding/Funnel Diagnostics Call Sites**: 23
- **Feature/Operational Telemetry**: 219

---

## Call Sites Detail

| # | File | Line | Event Name | Classification |
|---|---|---|---|---|
| 1 | `src/components/ads/AdSenseLoader.tsx` | 99 | `adsense.consent_changed` | operational/feature telemetry |
| 2 | `src/components/ads/AdSenseLoader.tsx` | 113 | `adsense.script_removed` | operational/feature telemetry |
| 3 | `src/components/ads/AdSenseLoader.tsx` | 130 | `adsense.load_attempt` | operational/feature telemetry |
| 4 | `src/components/ads/AdSenseLoader.tsx` | 140 | `adsense.load_success` | operational/feature telemetry |
| 5 | `src/components/ads/AdSenseLoader.tsx` | 159 | `adsense.load_failed` | operational/feature telemetry |
| 6 | `src/components/cards/PremiumSessionCard.tsx` | 315 | `session_card.capacity_refresh` | operational/feature telemetry |
| 7 | `src/components/cards/PremiumSessionCard.tsx` | 327 | `session_card.capacity_fetch_error` | operational/feature telemetry |
| 8 | `src/components/cards/PremiumSessionCard.tsx` | 336 | `session_card.capacity_sub_status` | operational/feature telemetry |
| 9 | `src/components/cards/PremiumSessionCard.tsx` | 398 | `session_card.capacity_retry_scheduled` | operational/feature telemetry |
| 10 | `src/components/cards/PremiumSessionCard.tsx` | 426 | `session_card.capacity_manual_refresh` | operational/feature telemetry |
| 11 | `src/components/identity/PlayerCardExportSheet.tsx` | 129 | `share_card_opened` | operational/feature telemetry |
| 12 | `src/components/identity/PlayerCardExportSheet.tsx` | 197 | `player_card_share_clicked` | operational/feature telemetry |
| 13 | `src/components/identity/PlayerCardExportSheet.tsx` | 222 | `share_card_downloaded` | operational/feature telemetry |
| 14 | `src/components/identity/PlayerCardExportSheet.tsx` | 231 | `player_card_share_completed` | operational/feature telemetry |
| 15 | `src/components/identity/PlayerCardExportSheet.tsx` | 255 | `player_card_share_completed` | operational/feature telemetry |
| 16 | `src/components/identity/PlayerCardExportSheet.tsx` | 385 | `share_card_caption_copied` | operational/feature telemetry |
| 17 | `src/components/InstalledAppBanner.tsx` | 34 | `handoff.banner_shown` | operational/feature telemetry |
| 18 | `src/components/InstalledAppBanner.tsx` | 52 | `handoff.tap` | operational/feature telemetry |
| 19 | `src/components/legal/LegalConsentGate.tsx` | 90 | `legal.consent_prompt_shown` | operational/feature telemetry |
| 20 | `src/components/legal/LegalConsentGate.tsx` | 139 | `legal.consent_accept_failed` | operational/feature telemetry |
| 21 | `src/components/legal/LegalConsentGate.tsx` | 142 | `legal.consent_accepted` | operational/feature telemetry |
| 22 | `src/components/legal/LegalConsentGate.tsx` | 275 | `legal.doc_opened` | operational/feature telemetry |
| 23 | `src/components/legal/LegalReader.tsx` | 72 | `legal.doc_viewed` | operational/feature telemetry |
| 24 | `src/components/legal/LegalReader.tsx` | 159 | `legal.doc_print` | operational/feature telemetry |
| 25 | `src/components/LiveNearYou.tsx` | 298 | `discovery.nearby_rendered` | operational/feature telemetry |
| 26 | `src/components/LiveNearYou.tsx` | 334 | `discovery.gps_diag_opened` | operational/feature telemetry |
| 27 | `src/components/LiveNearYou.tsx` | 431 | `discovery.state_changed` | operational/feature telemetry |
| 28 | `src/components/LiveNearYou.tsx` | 455 | `discovery.headline_changed` | operational/feature telemetry |
| 29 | `src/components/LiveNearYou.tsx` | 467 | `discovery.insight_changed` | operational/feature telemetry |
| 30 | `src/components/LiveNearYou.tsx` | 773 | `discovery.expanded_info_opened` | operational/feature telemetry |
| 31 | `src/components/location/GpsDiagnosticsPanel.tsx` | 57 | `discovery.gps_refresh_clicked` | operational/feature telemetry |
| 32 | `src/components/location/LocationBenefitCard.tsx` | 49 | `location.benefit_card.enable_clicked` | operational/feature telemetry |
| 33 | `src/components/location/LocationBenefitCard.tsx` | 55 | `location.benefit_card.dismissed` | operational/feature telemetry |
| 34 | `src/components/location/LocationConfirmPrompt.tsx` | 35 | `location.confirm_prompt.shown` | operational/feature telemetry |
| 35 | `src/components/location/LocationConfirmPrompt.tsx` | 49 | `location.confirm_prompt.picker_opened` | operational/feature telemetry |
| 36 | `src/components/location/LocationConfirmPrompt.tsx` | 57 | `location.confirm_prompt.dismissed` | operational/feature telemetry |
| 37 | `src/components/profile/MvpHistorySection.tsx` | 111 | `mvp_empty_cta_click` | operational/feature telemetry |
| 38 | `src/components/rewards/RewardsIntelligencePanel.tsx` | 446 | `rewards_timeline_tap` | operational/feature telemetry |
| 39 | `src/components/RouteErrorFallback.tsx` | 78 | `route_error_shown` | operational/feature telemetry |
| 40 | `src/components/RouteErrorFallback.tsx` | 87 | `route_error_cta_click` | operational/feature telemetry |
| 41 | `src/components/RouteErrorFallback.tsx` | 93 | `route_error_cta_click` | operational/feature telemetry |
| 42 | `src/components/sessions/DropPinPanel.tsx` | 162 | `venues.drop_pin_overlay_opened` | operational/feature telemetry |
| 43 | `src/components/sessions/DropPinPanel.tsx` | 224 | `venues.pin_overlay_leaflet_reinit_finished` | operational/feature telemetry |
| 44 | `src/components/sessions/DropPinPanel.tsx` | 249 | `venues.pin_overlay_map_failed` | operational/feature telemetry |
| 45 | `src/components/sessions/DropPinPanel.tsx` | 411 | `venues.pin_overlay_locate_me_tapped` | operational/feature telemetry |
| 46 | `src/components/sessions/DropPinPanel.tsx` | 431 | `venues.pin_overlay_nearby_selected` | operational/feature telemetry |
| 47 | `src/components/sessions/DropPinPanel.tsx` | 449 | `venues.pin_overlay_continue_clicked` | operational/feature telemetry |
| 48 | `src/components/sessions/DropPinPanel.tsx` | 482 | `venues.pin_overlay_confirmed` | operational/feature telemetry |
| 49 | `src/components/sessions/DropPinPanel.tsx` | 517 | `venues.pin_overlay_save_failed` | operational/feature telemetry |
| 50 | `src/components/sessions/DropPinPanel.tsx` | 585 | `venues.pin_overlay_drop_pin_clicked` | operational/feature telemetry |
| 51 | `src/components/sessions/ParticipantPaymentThread.tsx` | 129 | `payment_thread_unread_cleared` | operational/feature telemetry |
| 52 | `src/components/sessions/ParticipantPaymentThread.tsx` | 176 | `payment_reply_retry` | operational/feature telemetry |
| 53 | `src/components/sessions/ParticipantPaymentThread.tsx` | 212 | `payment_reply_retry` | operational/feature telemetry |
| 54 | `src/components/sessions/PlayerPrayerCard.tsx` | 117 | `prayer_context_load` | operational/feature telemetry |
| 55 | `src/components/sessions/PlayerPrayerCard.tsx` | 128 | `prayer_context_load` | operational/feature telemetry |
| 56 | `src/components/sessions/PlayerPrayerCard.tsx` | 160 | `nearest_mosque_load` | operational/feature telemetry |
| 57 | `src/components/sessions/PlayerPrayerCard.tsx` | 173 | `nearest_mosque_load` | operational/feature telemetry |
| 58 | `src/components/sessions/PlayerPrayerCard.tsx` | 196 | `prayer_context_retry` | operational/feature telemetry |
| 59 | `src/components/sessions/PlayerPrayerCard.tsx` | 204 | `nearest_mosque_retry` | operational/feature telemetry |
| 60 | `src/components/sessions/QrAttendancePass.tsx` | 203 | `pending_status_refresh` | operational/feature telemetry |
| 61 | `src/components/sessions/VenueMapPicker.tsx` | 180 | `venue_map_pin_drop` | operational/feature telemetry |
| 62 | `src/components/sessions/VenueMapPicker.tsx` | 296 | `venue_search_query` | operational/feature telemetry |
| 63 | `src/components/sessions/VenueMapPicker.tsx` | 307 | `venue_search_error` | operational/feature telemetry |
| 64 | `src/components/sessions/VenueMapPicker.tsx` | 345 | `venue_suggestion_click` | operational/feature telemetry |
| 65 | `src/components/sessions/VenueMapPicker.tsx` | 379 | `venue_empty_state_shown` | operational/feature telemetry |
| 66 | `src/components/sessions/VenueMapPicker.tsx` | 481 | `venue_empty_state_action` | operational/feature telemetry |
| 67 | `src/components/sessions/VenueMapPicker.tsx` | 495 | `venue_empty_state_action` | operational/feature telemetry |
| 68 | `src/components/sessions/VenuePickerSheet.tsx` | 247 | `venue_picker_category_change` | operational/feature telemetry |
| 69 | `src/components/sessions/VenuePickerSheet.tsx` | 254 | `venue_picker_show_all_from_empty` | operational/feature telemetry |
| 70 | `src/components/sessions/VenuePickerSheet.tsx` | 298 | `venues.drop_pin_opened` | operational/feature telemetry |
| 71 | `src/components/sessions/VenuePickerSheet.tsx` | 318 | `venues.drop_pin_closed` | operational/feature telemetry |
| 72 | `src/components/sessions/VenuePickerSheet.tsx` | 367 | `venue_picker_gps_header_shown` | operational/feature telemetry |
| 73 | `src/components/sessions/VenuePickerSheet.tsx` | 381 | `venue_picker_category_restored` | operational/feature telemetry |
| 74 | `src/components/sessions/VenuePickerSheet.tsx` | 457 | `venues.favorite_toggle` | operational/feature telemetry |
| 75 | `src/components/sessions/VenuePickerSheet.tsx` | 506 | `venue_picker_bucket_error` | operational/feature telemetry |
| 76 | `src/components/sessions/VenuePickerSheet.tsx` | 577 | `venues.region_fallback` | operational/feature telemetry |
| 77 | `src/components/sessions/VenuePickerSheet.tsx` | 742 | `venues.geocode_cascade_start` | operational/feature telemetry |
| 78 | `src/components/sessions/VenuePickerSheet.tsx` | 764 | `venues.geocode_attempt` | operational/feature telemetry |
| 79 | `src/components/sessions/VenuePickerSheet.tsx` | 777 | `venues.geocode_attempt_error` | operational/feature telemetry |
| 80 | `src/components/sessions/VenuePickerSheet.tsx` | 788 | `venues.geocode_cascade_hit` | operational/feature telemetry |
| 81 | `src/components/sessions/VenuePickerSheet.tsx` | 795 | `venues.geocode_cascade_fallback_pin` | operational/feature telemetry |
| 82 | `src/components/sessions/VenuePickerSheet.tsx` | 804 | `venues.geocode_cascade_error` | operational/feature telemetry |
| 83 | `src/components/sessions/VenuePickerSheet.tsx` | 938 | `venues.web_selected` | operational/feature telemetry |
| 84 | `src/components/sessions/VenuePickerSheet.tsx` | 981 | `venues.web_confirmed` | operational/feature telemetry |
| 85 | `src/components/sessions/VenuePickerSheet.tsx` | 988 | `venues.web_save_succeeded` | operational/feature telemetry |
| 86 | `src/components/sessions/VenuePickerSheet.tsx` | 1009 | `venues.web_save_failed` | operational/feature telemetry |
| 87 | `src/components/sessions/VenuePickerSheet.tsx` | 1262 | `venue_picker_retry` | operational/feature telemetry |
| 88 | `src/components/sessions/VenuePickerSheet.tsx` | 2770 | `venues.web_save_retry_clicked` | operational/feature telemetry |
| 89 | `src/components/settings/ConsentManagementSettings.tsx` | 143 | `legal.consent_accept_failed` | operational/feature telemetry |
| 90 | `src/components/settings/ConsentManagementSettings.tsx` | 146 | `legal.consent_accepted` | operational/feature telemetry |
| 91 | `src/components/settings/ConsentManagementSettings.tsx` | 233 | `legal.doc_opened` | operational/feature telemetry |
| 92 | `src/components/settings/HapticsSettings.tsx` | 13 | `settings_haptics_toggled` | operational/feature telemetry |
| 93 | `src/components/settings/LanguageSettings.tsx` | 23 | `settings.language_changed` | operational/feature telemetry |
| 94 | `src/components/settings/LanguageSettings.tsx` | 32 | `settings.language_direction_changed` | operational/feature telemetry |
| 95 | `src/components/settings/RegionSettings.tsx` | 46 | `settings.region_inferred` | operational/feature telemetry |
| 96 | `src/components/settings/RegionSettings.tsx` | 51 | `settings.region_changed` | operational/feature telemetry |
| 97 | `src/components/settings/RegionSettings.tsx` | 62 | `settings.region_changed` | operational/feature telemetry |
| 98 | `src/components/store/ProductDetail.tsx` | 442 | `product_view` | operational/feature telemetry |
| 99 | `src/components/store/Storefront.tsx` | 168 | `store_pull_to_refresh` | operational/feature telemetry |
| 100 | `src/components/store/Storefront.tsx` | 188 | `storefront_load_error` | operational/feature telemetry |

*(Showing first 100 of 242 total call sites)*

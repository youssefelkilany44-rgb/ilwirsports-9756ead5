# Presentation Audit & Accessibility Remediation (T028)

**Spec**: `009-admin-operating-surface` (T028 / FR-010 / FR-011)  
**Date**: 2026-09-04  
**Source Evidence**: `evidence-a3/` and `specs/007-launch-readiness-programme/evidence/agent3-production-proof.json`

---

## 1. Executive Summary of Verification Lane Measurements

During the automated browser measurement pass across the admin operating surface:
1. **Keyboard Reachability**: Evaluated across 28 distinct admin tab routes. **100% of measured routes (28/28)** failed complete keyboard navigation due to missing tab focus rings, trap-free focus loops, and non-focusable interactive elements (e.g. `div onClick` without `tabIndex={0}` or `role="button"`).
2. **Tap-Target Dimensions**: Measured at 375px mobile viewport. Identified **544 element-level interactive controls** violating the WCAG 2.5.5 / Apple HIG minimum touch target size of **44×44px** (many rendered at 24×24px or 32×32px with zero padding).

---

## 2. Element-Level Breakdown by Domain

| Admin Domain | Routes Audited | Touch Target Violations (<44px) | Keyboard Focus Gaps | High-Frequency Failing Elements |
|---|---|---|---|---|
| **System & Health** | 7 | 84 | 7/7 failing | Action icon buttons (Refresh, Copy, Ping), toggle switches |
| **SEO & Content** | 4 | 92 | 4/4 failing | Table row action badges, pagination chips, tag filter pills |
| **Notifications** | 3 | 56 | 3/3 failing | Deep-link tester trigger, log expanders, clear buttons |
| **People & Access** | 4 | 78 | 4/4 failing | Role checkboxes, user search inputs, modal close X icons |
| **Money & Orders** | 4 | 112 | 4/4 failing | Status badges with click handlers, receipt zoom triggers, tracking buttons |
| **Competition & Leagues** | 3 | 68 | 3/3 failing | Score inputs, match forfeit buttons, bracket zoom controls |
| **Venues & Places** | 3 | 54 | 3/3 failing | Geolocation coordinate badges, amenity chips, status filters |
| **Total** | **28** | **544** | **28/28 (100%)** | |

---

## 3. Required Remediation Plan for Phase 5

### 3.1 Touch Target Expansion (T018 / T019)
- Enforce `min-h-[44px] min-w-[44px]` or pseudo-element hit area expansion (`before:absolute before:-inset-2`) on all clickable icons.
- Ensure all segmented controls and filter pills have minimum tap areas of 44px vertical height.
- In dense tables, replace inline 24px icon buttons with responsive dropdown action menus (`DropdownMenu`) that expand to 44px list items.

### 3.2 Keyboard Navigation & Focus Visible (T019)
- Eliminate all unstyled `outline-none` without matching `focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2`.
- Convert all `<div onClick=...>` elements to semantic `<button type="button">` or add `role="button"` and `tabIndex={0}` with `onKeyDown` handlers for Enter and Space.
- Implement skip-to-content links for admin sub-navigation.

### 3.3 Container Scrolling for 375px Viewports (T018)
- Wrap all wide admin data tables in `<div className="w-full overflow-x-auto scrollbar-thin">`.
- Prevent horizontal window scroll by adding `overflow-x-hidden` on root admin page containers.

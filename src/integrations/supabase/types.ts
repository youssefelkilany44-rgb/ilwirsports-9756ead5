export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      account_classifications: {
        Row: {
          account_kind: Database["public"]["Enums"]["account_kind"]
          classified_at: string
          classified_by: string | null
          reason: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_kind?: Database["public"]["Enums"]["account_kind"]
          classified_at?: string
          classified_by?: string | null
          reason?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          account_kind?: Database["public"]["Enums"]["account_kind"]
          classified_at?: string
          classified_by?: string | null
          reason?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_classifications_classified_by_fkey"
            columns: ["classified_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "account_classifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      achievements: {
        Row: {
          category: Database["public"]["Enums"]["xp_category"]
          code: string
          created_at: string
          description: string
          icon: string | null
          is_hidden: boolean
          rarity_computed_at: string | null
          rarity_count: number | null
          rarity_pct: number | null
          rarity_tier: string | null
          threshold_amount: number | null
          tier: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          category: Database["public"]["Enums"]["xp_category"]
          code: string
          created_at?: string
          description: string
          icon?: string | null
          is_hidden?: boolean
          rarity_computed_at?: string | null
          rarity_count?: number | null
          rarity_pct?: number | null
          rarity_tier?: string | null
          threshold_amount?: number | null
          tier?: string | null
          title: string
        }
        Update: {
          category?: Database["public"]["Enums"]["xp_category"]
          code?: string
          created_at?: string
          description?: string
          icon?: string | null
          is_hidden?: boolean
          rarity_computed_at?: string | null
          rarity_count?: number | null
          rarity_pct?: number | null
          rarity_tier?: string | null
          threshold_amount?: number | null
          tier?: string | null
          title?: string
        }
        Relationships: []
      }
      ad_secret_meta: {
        Row: {
          last4: string | null
          set_at: string
          set_by: string | null
          slot: string
        }
        ComputedFields: never
        Insert: {
          last4?: string | null
          set_at?: string
          set_by?: string | null
          slot: string
        }
        Update: {
          last4?: string | null
          set_at?: string
          set_by?: string | null
          slot?: string
        }
        Relationships: []
      }
      admin_audit_log: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string
          after: Json | null
          before: Json | null
          created_at: string
          id: string
          metadata: NonNullable<Json>
          resource_id: string | null
          resource_type: string
          target_id: string | null
          target_table: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_id: string
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          resource_id?: string | null
          resource_type: string
          target_id?: string | null
          target_table?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          resource_id?: string | null
          resource_type?: string
          target_id?: string | null
          target_table?: string | null
        }
        Relationships: []
      }
      admin_email_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          alert_type: string
          created_at: string
          failure_count: number
          id: string
          message: string
          sample: Json | null
          severity: string
          window_minutes: number
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_type: string
          created_at?: string
          failure_count?: number
          id?: string
          message: string
          sample?: Json | null
          severity: string
          window_minutes?: number
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_type?: string
          created_at?: string
          failure_count?: number
          id?: string
          message?: string
          sample?: Json | null
          severity?: string
          window_minutes?: number
        }
        Relationships: []
      }
      admin_invites: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["app_role"]
          token: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          token: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          token?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: []
      }
      admin_linter_warnings: {
        Row: {
          code: string
          id: string
          label: string
          note: string | null
          seen_at: string
          target: string
        }
        ComputedFields: never
        Insert: {
          code: string
          id?: string
          label: string
          note?: string | null
          seen_at?: string
          target: string
        }
        Update: {
          code?: string
          id?: string
          label?: string
          note?: string | null
          seen_at?: string
          target?: string
        }
        Relationships: []
      }
      admin_preview_prefs: {
        Row: {
          diagnostics_collapsed: boolean
          pinned_admin_tabs: string[]
          preview_version_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          diagnostics_collapsed?: boolean
          pinned_admin_tabs?: string[]
          preview_version_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          diagnostics_collapsed?: boolean
          pinned_admin_tabs?: string[]
          preview_version_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_preview_prefs_preview_version_id_fkey"
            columns: ["preview_version_id"]
            isOneToOne: false
            referencedRelation: "store_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_security_findings: {
        Row: {
          added_at: string
          description: string
          id: string
          internal_id: string
          scanner_name: string
          severity: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          description?: string
          id?: string
          internal_id: string
          scanner_name?: string
          severity: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          added_at?: string
          description?: string
          id?: string
          internal_id?: string
          scanner_name?: string
          severity?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      admin_security_scan_meta: {
        Row: {
          id: number
          last_scan_at: string | null
          last_scan_note: string
          last_scan_status: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          last_scan_at?: string | null
          last_scan_note?: string
          last_scan_status?: string
        }
        Update: {
          id?: number
          last_scan_at?: string | null
          last_scan_note?: string
          last_scan_status?: string
        }
        Relationships: []
      }
      admin_test_calls: {
        Row: {
          admin_id: string
          answer: string | null
          bland_call_id: string | null
          created_at: string
          duration_seconds: number | null
          error: string | null
          id: string
          phone: string
          status: string
          summary: string | null
          transcript: string | null
          updated_at: string
          voice: string | null
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          answer?: string | null
          bland_call_id?: string | null
          created_at?: string
          duration_seconds?: number | null
          error?: string | null
          id?: string
          phone: string
          status?: string
          summary?: string | null
          transcript?: string | null
          updated_at?: string
          voice?: string | null
        }
        Update: {
          admin_id?: string
          answer?: string | null
          bland_call_id?: string | null
          created_at?: string
          duration_seconds?: number | null
          error?: string | null
          id?: string
          phone?: string
          status?: string
          summary?: string | null
          transcript?: string | null
          updated_at?: string
          voice?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_test_calls_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      ai_call_config: {
        Row: {
          id: string
          marketing_enabled: boolean
          marketing_line: string
          script_template: string
          updated_at: string
          updated_by: string | null
          voice: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          marketing_enabled?: boolean
          marketing_line?: string
          script_template?: string
          updated_at?: string
          updated_by?: string | null
          voice?: string
        }
        Update: {
          id?: string
          marketing_enabled?: boolean
          marketing_line?: string
          script_template?: string
          updated_at?: string
          updated_by?: string | null
          voice?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_call_config_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      ai_coach_snapshots: {
        Row: {
          generated_at: string
          payload: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          generated_at?: string
          payload?: NonNullable<Json>
          user_id: string
        }
        Update: {
          generated_at?: string
          payload?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      analytics_events: {
        Row: {
          created_at: string
          id: string
          name: string
          path: string | null
          props: NonNullable<Json>
          session_id: string | null
          user_id: string | null
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          path?: string | null
          props?: NonNullable<Json>
          session_id?: string | null
          user_id?: string | null
          visitor_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          path?: string | null
          props?: NonNullable<Json>
          session_id?: string | null
          user_id?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      app_secrets: {
        Row: {
          created_at: string
          key: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          value: string
        }
        Update: {
          created_at?: string
          key?: string
          value?: string
        }
        Relationships: []
      }
      article_agent_memory: {
        Row: {
          canonical_url: string | null
          checked_at: string
          keywords: NonNullable<Json>
          kind: string
          last_action: string
          last_reason: string | null
          next_review_at: string | null
          source_ids: NonNullable<Json>
          state: string
          topic_key: string
        }
        ComputedFields: never
        Insert: {
          canonical_url?: string | null
          checked_at?: string
          keywords?: NonNullable<Json>
          kind: string
          last_action: string
          last_reason?: string | null
          next_review_at?: string | null
          source_ids?: NonNullable<Json>
          state: string
          topic_key: string
        }
        Update: {
          canonical_url?: string | null
          checked_at?: string
          keywords?: NonNullable<Json>
          kind?: string
          last_action?: string
          last_reason?: string | null
          next_review_at?: string | null
          source_ids?: NonNullable<Json>
          state?: string
          topic_key?: string
        }
        Relationships: []
      }
      article_agent_revisions: {
        Row: {
          article_id: string
          created_at: string
          id: string
          previous_content: NonNullable<Json>
          revision_reason: string
          source_updated_at: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          created_at?: string
          id?: string
          previous_content: NonNullable<Json>
          revision_reason: string
          source_updated_at: string
        }
        Update: {
          article_id?: string
          created_at?: string
          id?: string
          previous_content?: NonNullable<Json>
          revision_reason?: string
          source_updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_agent_revisions_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_agent_runs: {
        Row: {
          claimed_at: string
          detail: string | null
          finished_at: string | null
          id: string
          kind: string
          run_day: string
          slot: number
          status: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          detail?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          run_day: string
          slot?: number
          status?: string
        }
        Update: {
          claimed_at?: string
          detail?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          run_day?: string
          slot?: number
          status?: string
        }
        Relationships: []
      }
      article_agent_weekly_reports: {
        Row: {
          attempts: number
          claimed_at: string
          detail: string | null
          id: string
          recipient_hash: string
          sent_at: string | null
          status: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string
          detail?: string | null
          id?: string
          recipient_hash: string
          sent_at?: string | null
          status?: string
          week_start: string
        }
        Update: {
          attempts?: number
          claimed_at?: string
          detail?: string | null
          id?: string
          recipient_hash?: string
          sent_at?: string | null
          status?: string
          week_start?: string
        }
        Relationships: []
      }
      article_comment_rate_limits: {
        Row: {
          comment_count: number
          user_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          comment_count?: number
          user_id: string
          window_start: string
        }
        Update: {
          comment_count?: number
          user_id?: string
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_comment_rate_limits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      article_comment_reports: {
        Row: {
          comment_id: string
          created_at: string
          id: string
          reason: string
          reporter_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_comment_reports_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "article_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_comment_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      article_comments: {
        Row: {
          article_id: string
          body: string
          created_at: string
          deleted_at: string | null
          id: string
          moderated_at: string | null
          moderated_by: string | null
          moderation_reason: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          body: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          status?: string
          user_id: string
        }
        Update: {
          article_id?: string
          body?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_comments_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_comments_moderated_by_fkey"
            columns: ["moderated_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "article_comments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      article_product_event_receipts: {
        Row: {
          consumed_at: string
          event_id: string
          outcome: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string
          event_id: string
          outcome: string
          product_id: string
        }
        Update: {
          consumed_at?: string
          event_id?: string
          outcome?: string
          product_id?: string
        }
        Relationships: []
      }
      article_reactions: {
        Row: {
          article_id: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          article_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_reactions_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      articles: {
        Row: {
          author_name: string | null
          body_md: string
          city: string | null
          country_code: string | null
          created_at: string
          excerpt: string | null
          faq: NonNullable<Json>
          featured: boolean
          hero_job_error: string | null
          hero_job_started_at: string | null
          hero_job_status: string
          hero_url: string | null
          id: string
          meta_description: string | null
          metadata: NonNullable<Json>
          product_id: string | null
          published_at: string | null
          seo_title: string | null
          session_id: string | null
          slug: string
          sport_slug: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          body_md?: string
          city?: string | null
          country_code?: string | null
          created_at?: string
          excerpt?: string | null
          faq?: NonNullable<Json>
          featured?: boolean
          hero_job_error?: string | null
          hero_job_started_at?: string | null
          hero_job_status?: string
          hero_url?: string | null
          id?: string
          meta_description?: string | null
          metadata?: NonNullable<Json>
          product_id?: string | null
          published_at?: string | null
          seo_title?: string | null
          session_id?: string | null
          slug: string
          sport_slug?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          author_name?: string | null
          body_md?: string
          city?: string | null
          country_code?: string | null
          created_at?: string
          excerpt?: string | null
          faq?: NonNullable<Json>
          featured?: boolean
          hero_job_error?: string | null
          hero_job_started_at?: string | null
          hero_job_status?: string
          hero_url?: string | null
          id?: string
          meta_description?: string | null
          metadata?: NonNullable<Json>
          product_id?: string | null
          published_at?: string | null
          seo_title?: string | null
          session_id?: string | null
          slug?: string
          sport_slug?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "articles_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_anomalies: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          device_hash: string | null
          flex_match_id: string | null
          id: string
          kind: string
          resolved_at: string | null
          resolved_by: string | null
          session_id: string | null
          severity: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          device_hash?: string | null
          flex_match_id?: string | null
          id?: string
          kind: string
          resolved_at?: string | null
          resolved_by?: string | null
          session_id?: string | null
          severity?: number
          user_id?: string | null
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          device_hash?: string | null
          flex_match_id?: string | null
          id?: string
          kind?: string
          resolved_at?: string | null
          resolved_by?: string | null
          session_id?: string | null
          severity?: number
          user_id?: string | null
        }
        Relationships: []
      }
      attendance_anomaly_log: {
        Row: {
          created_at: string
          id: number
          kind: string
          metadata: NonNullable<Json>
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          kind: string
          metadata?: NonNullable<Json>
          session_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: never
          kind?: string
          metadata?: NonNullable<Json>
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      attendance_audit_log: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          new_status: string | null
          note: string | null
          participant_id: string
          previous_status: string | null
          session_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          new_status?: string | null
          note?: string | null
          participant_id: string
          previous_status?: string | null
          session_id: string
          source?: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          new_status?: string | null
          note?: string | null
          participant_id?: string
          previous_status?: string | null
          session_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_audit_log_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "session_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_audit_log_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "session_participants_host"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_audit_log_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_presence: {
        Row: {
          accuracy_m: number | null
          created_at: string
          device_hash: string | null
          distance_m: number | null
          flex_match_id: string | null
          id: string
          pair_ref: string | null
          platform: string | null
          session_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          created_at?: string
          device_hash?: string | null
          distance_m?: number | null
          flex_match_id?: string | null
          id?: string
          pair_ref?: string | null
          platform?: string | null
          session_id?: string | null
          user_id: string
        }
        Update: {
          accuracy_m?: number | null
          created_at?: string
          device_hash?: string | null
          distance_m?: number | null
          flex_match_id?: string | null
          id?: string
          pair_ref?: string | null
          platform?: string | null
          session_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_presence_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_presence_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      attendance_proofs: {
        Row: {
          accuracy_m: number | null
          confidence: number
          created_at: string
          decision: string
          device_hash: string | null
          distance_m: number | null
          flex_match_id: string | null
          geo_result: string | null
          id: string
          kind: string
          pair_distance_m: number | null
          reasons: string[]
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          scanner_id: string | null
          session_id: string | null
          signals: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          confidence: number
          created_at?: string
          decision: string
          device_hash?: string | null
          distance_m?: number | null
          flex_match_id?: string | null
          geo_result?: string | null
          id?: string
          kind: string
          pair_distance_m?: number | null
          reasons?: string[]
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          scanner_id?: string | null
          session_id?: string | null
          signals?: NonNullable<Json>
          user_id: string
        }
        Update: {
          accuracy_m?: number | null
          confidence?: number
          created_at?: string
          decision?: string
          device_hash?: string | null
          distance_m?: number | null
          flex_match_id?: string | null
          geo_result?: string | null
          id?: string
          kind?: string
          pair_distance_m?: number | null
          reasons?: string[]
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          scanner_id?: string | null
          session_id?: string | null
          signals?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_proofs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_proofs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      attendance_qr_challenges: {
        Row: {
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          nonce_hash: string
          participant_id: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          nonce_hash: string
          participant_id: string
          session_id: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          nonce_hash?: string
          participant_id?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_qr_challenges_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "session_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_qr_challenges_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "session_participants_host"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_qr_challenges_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_qr_challenges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      auth_event_log: {
        Row: {
          created_at: string
          email: string | null
          error_code: string | null
          error_message: string | null
          event: string
          id: string
          ip: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          error_code?: string | null
          error_message?: string | null
          event: string
          id?: string
          ip?: string | null
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          error_code?: string | null
          error_message?: string | null
          event?: string
          id?: string
          ip?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      barakah_fund_ledger: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          offer_id: string | null
          order_id: string | null
          source: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          id?: string
          offer_id?: string | null
          order_id?: string | null
          source?: string
          user_id?: string | null
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          offer_id?: string | null
          order_id?: string | null
          source?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "barakah_fund_ledger_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "store_gwp_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barakah_fund_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barakah_fund_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barakah_fund_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      branding_assets: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          generated_paths: NonNullable<Json>
          id: string
          master_icon_path: string
          version_hash: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          generated_paths?: NonNullable<Json>
          id?: string
          master_icon_path: string
          version_hash: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          generated_paths?: NonNullable<Json>
          id?: string
          master_icon_path?: string
          version_hash?: string
        }
        Relationships: []
      }
      branding_publication_audit: {
        Row: {
          action: string
          actor: string
          created_at: string
          current_asset_id: string
          id: string
          previous_asset_id: string | null
          slot: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor: string
          created_at?: string
          current_asset_id: string
          id?: string
          previous_asset_id?: string | null
          slot: string
        }
        Update: {
          action?: string
          actor?: string
          created_at?: string
          current_asset_id?: string
          id?: string
          previous_asset_id?: string | null
          slot?: string
        }
        Relationships: []
      }
      branding_social_assets: {
        Row: {
          active: boolean
          created_at: string
          created_by: string
          height: number
          id: string
          mime_type: string
          slot: string
          storage_path: string
          version_hash: string
          width: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string
          height: number
          id?: string
          mime_type: string
          slot: string
          storage_path: string
          version_hash: string
          width: number
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string
          height?: number
          id?: string
          mime_type?: string
          slot?: string
          storage_path?: string
          version_hash?: string
          width?: number
        }
        Relationships: []
      }
      cart_items: {
        Row: {
          cart_id: string
          created_at: string
          customer_input_snapshot: Json | null
          id: string
          line_key: string
          quantity: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          cart_id: string
          created_at?: string
          customer_input_snapshot?: Json | null
          id?: string
          line_key?: string
          quantity?: number
          variant_id: string
        }
        Update: {
          cart_id?: string
          created_at?: string
          customer_input_snapshot?: Json | null
          id?: string
          line_key?: string
          quantity?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      carts: {
        Row: {
          created_at: string
          id: string
          last_activity_at: string
          recovery_code: string | null
          recovery_email_sent_at: string | null
          recovery_push_sent_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_activity_at?: string
          recovery_code?: string | null
          recovery_email_sent_at?: string | null
          recovery_push_sent_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_activity_at?: string
          recovery_code?: string | null
          recovery_email_sent_at?: string | null
          recovery_push_sent_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      client_error_ingest_drops: {
        Row: {
          dedupe_key: string
          drop_count: number
          first_dropped_at: string
          last_dropped_at: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          dedupe_key?: string
          drop_count?: number
          first_dropped_at?: string
          last_dropped_at?: string
          reason: string
        }
        Update: {
          dedupe_key?: string
          drop_count?: number
          first_dropped_at?: string
          last_dropped_at?: string
          reason?: string
        }
        Relationships: []
      }
      client_error_occurrences: {
        Row: {
          browser_instance_hash: string | null
          context: NonNullable<Json>
          dedupe_key: string
          error_id: string | null
          id: string
          message: string | null
          occurred_at: string
          route: string | null
          source: string | null
          user_agent_summary: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          browser_instance_hash?: string | null
          context?: NonNullable<Json>
          dedupe_key: string
          error_id?: string | null
          id?: string
          message?: string | null
          occurred_at?: string
          route?: string | null
          source?: string | null
          user_agent_summary?: string | null
          user_id?: string | null
        }
        Update: {
          browser_instance_hash?: string | null
          context?: NonNullable<Json>
          dedupe_key?: string
          error_id?: string | null
          id?: string
          message?: string | null
          occurred_at?: string
          route?: string | null
          source?: string | null
          user_agent_summary?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_error_occurrences_error_id_fkey"
            columns: ["error_id"]
            isOneToOne: false
            referencedRelation: "client_errors"
            referencedColumns: ["id"]
          },
        ]
      }
      client_error_prune_runs: {
        Row: {
          deleted_count: number
          id: string
          ran_at: string
          triggered_by: string
        }
        ComputedFields: never
        Insert: {
          deleted_count?: number
          id?: string
          ran_at?: string
          triggered_by?: string
        }
        Update: {
          deleted_count?: number
          id?: string
          ran_at?: string
          triggered_by?: string
        }
        Relationships: []
      }
      client_errors: {
        Row: {
          context: Json | null
          created_at: string
          dedupe_key: string | null
          first_seen_at: string
          id: string
          last_seen_at: string
          message: string
          occurrences: number
          route: string | null
          session_id: string | null
          source: string | null
          stack: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          context?: Json | null
          created_at?: string
          dedupe_key?: string | null
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          message: string
          occurrences?: number
          route?: string | null
          session_id?: string | null
          source?: string | null
          stack?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          context?: Json | null
          created_at?: string
          dedupe_key?: string | null
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          message?: string
          occurrences?: number
          route?: string | null
          session_id?: string | null
          source?: string | null
          stack?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      club_announcements: {
        Row: {
          author_id: string
          body: string | null
          club_id: string
          created_at: string
          id: string
          pinned: boolean
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body?: string | null
          club_id: string
          created_at?: string
          id?: string
          pinned?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string | null
          club_id?: string
          created_at?: string
          id?: string
          pinned?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_announcements_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_chat_channels: {
        Row: {
          club_id: string
          created_at: string
          enabled: boolean
          id: string
          retention_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          enabled?: boolean
          id?: string
          retention_days?: number
          updated_at?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          enabled?: boolean
          id?: string
          retention_days?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_chat_channels_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_chat_messages: {
        Row: {
          body: string
          channel_id: string
          created_at: string
          deleted_at: string | null
          id: string
          sender_id: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          channel_id: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          sender_id?: string | null
        }
        Update: {
          body?: string
          channel_id?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          sender_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_chat_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "club_chat_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      club_chat_moderation_logs: {
        Row: {
          action: string
          actor_id: string | null
          club_id: string
          created_at: string
          id: string
          reason: string
          target_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          club_id: string
          created_at?: string
          id?: string
          reason: string
          target_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          club_id?: string
          created_at?: string
          id?: string
          reason?: string
          target_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_chat_moderation_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "club_chat_moderation_logs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_chat_moderation_logs_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      club_chat_reports: {
        Row: {
          created_at: string
          id: string
          message_id: string
          reason: string
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message_id: string
          reason: string
          reporter_id: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          message_id?: string
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_chat_reports_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "club_chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_chat_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "club_chat_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      club_delete_audit: {
        Row: {
          club_id: string
          created_at: string
          id: string
          outcome: string
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          outcome: string
          reason?: string | null
          user_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          outcome?: string
          reason?: string | null
          user_id?: string
        }
        Relationships: []
      }
      club_honours: {
        Row: {
          awarded_at: string
          club_id: string
          id: string
          kind: string
          metadata: NonNullable<Json>
          ref_id: string | null
          ref_type: string
          season_id: string | null
        }
        ComputedFields: never
        Insert: {
          awarded_at?: string
          club_id: string
          id?: string
          kind: string
          metadata?: NonNullable<Json>
          ref_id?: string | null
          ref_type: string
          season_id?: string | null
        }
        Update: {
          awarded_at?: string
          club_id?: string
          id?: string
          kind?: string
          metadata?: NonNullable<Json>
          ref_id?: string | null
          ref_type?: string
          season_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_honours_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_honours_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      club_join_requests: {
        Row: {
          club_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decline_reason: string | null
          id: string
          message: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          id?: string
          message?: string | null
          status?: string
          user_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          id?: string
          message?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_join_requests_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_join_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "club_join_requests_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "club_join_requests_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_join_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      club_member_mutes: {
        Row: {
          club_id: string
          created_at: string
          muted_until: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          muted_until: string
          user_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          muted_until?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_member_mutes_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_member_mutes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      club_members: {
        Row: {
          club_id: string
          id: string
          joined_at: string
          role: Database["public"]["Enums"]["club_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          id?: string
          joined_at?: string
          role?: Database["public"]["Enums"]["club_role"]
          user_id: string
        }
        Update: {
          club_id?: string
          id?: string
          joined_at?: string
          role?: Database["public"]["Enums"]["club_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_members_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_members_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "club_members_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_membership_plans: {
        Row: {
          active: boolean
          cancellation_policy: string | null
          club_id: string
          created_at: string
          created_by: string | null
          currency: string
          description: string | null
          expiry_rule: string | null
          fee_cents: number
          id: string
          name: string
          period: string
          recipient: string
          refund_policy: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          cancellation_policy?: string | null
          club_id: string
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          expiry_rule?: string | null
          fee_cents: number
          id?: string
          name: string
          period: string
          recipient?: string
          refund_policy?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          cancellation_policy?: string | null
          club_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          expiry_rule?: string | null
          fee_cents?: number
          id?: string
          name?: string
          period?: string
          recipient?: string
          refund_policy?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_membership_plans_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_memberships: {
        Row: {
          amount_cents: number | null
          approved_at: string | null
          approved_by: string | null
          club_id: string
          created_at: string
          currency: string | null
          expires_at: string | null
          id: string
          payment_method: string | null
          payment_mode: string | null
          payment_ref: string | null
          payment_url: string | null
          plan_id: string
          renewal_reminder_sent_at: string | null
          started_at: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number | null
          approved_at?: string | null
          approved_by?: string | null
          club_id: string
          created_at?: string
          currency?: string | null
          expires_at?: string | null
          id?: string
          payment_method?: string | null
          payment_mode?: string | null
          payment_ref?: string | null
          payment_url?: string | null
          plan_id: string
          renewal_reminder_sent_at?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number | null
          approved_at?: string | null
          approved_by?: string | null
          club_id?: string
          created_at?: string
          currency?: string | null
          expires_at?: string | null
          id?: string
          payment_method?: string | null
          payment_mode?: string | null
          payment_ref?: string | null
          payment_url?: string | null
          plan_id?: string
          renewal_reminder_sent_at?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_memberships_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_memberships_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "club_membership_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      club_ownership_audit: {
        Row: {
          actor: string
          club_id: string
          created_at: string
          id: string
          new_owner: string
          previous_owner: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          club_id: string
          created_at?: string
          id?: string
          new_owner: string
          previous_owner: string
        }
        Update: {
          actor?: string
          club_id?: string
          created_at?: string
          id?: string
          new_owner?: string
          previous_owner?: string
        }
        Relationships: []
      }
      club_rankings: {
        Row: {
          club_id: string
          current_division: string | null
          losses: number
          mvp_count: number
          points: number
          updated_at: string
          user_id: string
          wins: number
        }
        ComputedFields: never
        Insert: {
          club_id: string
          current_division?: string | null
          losses?: number
          mvp_count?: number
          points?: number
          updated_at?: string
          user_id: string
          wins?: number
        }
        Update: {
          club_id?: string
          current_division?: string | null
          losses?: number
          mvp_count?: number
          points?: number
          updated_at?: string
          user_id?: string
          wins?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_rankings_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "club_rankings_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_social_links: {
        Row: {
          club_id: string
          created_at: string
          id: string
          is_public: boolean
          platform: string
          url: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          is_public?: boolean
          platform: string
          url: string
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          is_public?: boolean
          platform?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_social_links_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_sponsors: {
        Row: {
          club_id: string
          id: string
          sponsor_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          id?: string
          sponsor_id: string
        }
        Update: {
          club_id?: string
          id?: string
          sponsor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_sponsors_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_sponsors_sponsor_id_fkey"
            columns: ["sponsor_id"]
            isOneToOne: false
            referencedRelation: "sponsors"
            referencedColumns: ["id"]
          },
        ]
      }
      club_sponsors_board: {
        Row: {
          club_id: string
          created_at: string
          display_order: number
          id: string
          link_url: string | null
          logo_url: string | null
          name: string
          tier: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          display_order?: number
          id?: string
          link_url?: string | null
          logo_url?: string | null
          name: string
          tier?: string
        }
        Update: {
          club_id?: string
          created_at?: string
          display_order?: number
          id?: string
          link_url?: string | null
          logo_url?: string | null
          name?: string
          tier?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_sponsors_board_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_verification_audit: {
        Row: {
          club_id: string
          granted_at: string
          granted_by: string
          id: string
          reason: string | null
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          granted_at?: string
          granted_by: string
          id?: string
          reason?: string | null
          revoked_at?: string | null
        }
        Update: {
          club_id?: string
          granted_at?: string
          granted_by?: string
          id?: string
          reason?: string | null
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_verification_audit_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_verification_audit_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "club_verification_audit_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      clubs: {
        Row: {
          banner_url: string | null
          city: string | null
          country_code: string | null
          created_at: string
          description: string | null
          featured: boolean
          id: string
          is_public: boolean
          is_recruiting: boolean
          join_policy: string
          listing_kind: string | null
          logo_url: string | null
          member_count: number
          name: string
          owner_id: string
          region: string | null
          reliability_pct: number | null
          slug: string
          sport_id: string | null
          suspended: boolean
          suspended_at: string | null
          suspended_by: string | null
          suspended_reason: string | null
          tags: string[]
          updated_at: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          banner_url?: string | null
          city?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          featured?: boolean
          id?: string
          is_public?: boolean
          is_recruiting?: boolean
          join_policy?: string
          listing_kind?: string | null
          logo_url?: string | null
          member_count?: number
          name: string
          owner_id: string
          region?: string | null
          reliability_pct?: number | null
          slug: string
          sport_id?: string | null
          suspended?: boolean
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string | null
          tags?: string[]
          updated_at?: string
          verified?: boolean
        }
        Update: {
          banner_url?: string | null
          city?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          featured?: boolean
          id?: string
          is_public?: boolean
          is_recruiting?: boolean
          join_policy?: string
          listing_kind?: string | null
          logo_url?: string | null
          member_count?: number
          name?: string
          owner_id?: string
          region?: string | null
          reliability_pct?: number | null
          slug?: string
          sport_id?: string | null
          suspended?: boolean
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string | null
          tags?: string[]
          updated_at?: string
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "clubs_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubs_suspended_by_fkey"
            columns: ["suspended_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      commerce_free_reward_grants: {
        Row: {
          code: string
          currency: string
          expires_at: string
          id: string
          issued_at: string
          issued_min_margin_bps: number
          issued_scope: Json | null
          issued_targets: NonNullable<Json>
          last_reminder_sent_at: string | null
          percent: number
          policy_revision: string
          reminder_cycle_count: number
          source_claim_id: string
          source_product_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          currency: string
          expires_at: string
          id?: string
          issued_at: string
          issued_min_margin_bps: number
          issued_scope?: Json | null
          issued_targets: NonNullable<Json>
          last_reminder_sent_at?: string | null
          percent: number
          policy_revision: string
          reminder_cycle_count?: number
          source_claim_id: string
          source_product_id: string
          user_id: string
        }
        Update: {
          code?: string
          currency?: string
          expires_at?: string
          id?: string
          issued_at?: string
          issued_min_margin_bps?: number
          issued_scope?: Json | null
          issued_targets?: NonNullable<Json>
          last_reminder_sent_at?: string | null
          percent?: number
          policy_revision?: string
          reminder_cycle_count?: number
          source_claim_id?: string
          source_product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_free_reward_grants_source_claim_id_fkey"
            columns: ["source_claim_id"]
            isOneToOne: true
            referencedRelation: "free_claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_free_reward_grants_source_product_id_fkey"
            columns: ["source_product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_free_reward_grants_source_product_id_fkey"
            columns: ["source_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_free_reward_grants_source_product_id_fkey"
            columns: ["source_product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_free_reward_grants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      commerce_free_reward_policies: {
        Row: {
          cost_evidence: string
          currency: string
          enabled: boolean
          expiry_days: number
          min_margin_bps: number
          percent: number
          revision: string
          scope: Json | null
          source_product_id: string
          targets: NonNullable<Json>
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          cost_evidence: string
          currency: string
          enabled?: boolean
          expiry_days: number
          min_margin_bps: number
          percent: number
          revision?: string
          scope?: Json | null
          source_product_id: string
          targets: NonNullable<Json>
          updated_at?: string
          updated_by: string
        }
        Update: {
          cost_evidence?: string
          currency?: string
          enabled?: boolean
          expiry_days?: number
          min_margin_bps?: number
          percent?: number
          revision?: string
          scope?: Json | null
          source_product_id?: string
          targets?: NonNullable<Json>
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_free_reward_policies_source_product_id_fkey"
            columns: ["source_product_id"]
            isOneToOne: true
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_free_reward_policies_source_product_id_fkey"
            columns: ["source_product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_free_reward_policies_source_product_id_fkey"
            columns: ["source_product_id"]
            isOneToOne: true
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_welcome_claims: {
        Row: {
          claimed_at: string
          order_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          order_id: string
          user_id: string
        }
        Update: {
          claimed_at?: string
          order_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_welcome_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_welcome_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_welcome_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_welcome_claims_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      country_sports: {
        Row: {
          country: string
          currency: string
          default_city: string | null
          name: string
          top_sports: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country: string
          currency?: string
          default_city?: string | null
          name: string
          top_sports?: string[]
          updated_at?: string
        }
        Update: {
          country?: string
          currency?: string
          default_city?: string | null
          name?: string
          top_sports?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      coverage_reports: {
        Row: {
          created_at: string
          error: string | null
          filters: NonNullable<Json>
          generated_at: string
          id: string
          kind: string
          report: Json | null
          status: string
          totals: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          filters?: NonNullable<Json>
          generated_at?: string
          id?: string
          kind: string
          report?: Json | null
          status?: string
          totals?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          error?: string | null
          filters?: NonNullable<Json>
          generated_at?: string
          id?: string
          kind?: string
          report?: Json | null
          status?: string
          totals?: NonNullable<Json>
        }
        Relationships: []
      }
      deep_link_test_events: {
        Row: {
          admin_id: string
          campaign_id: string | null
          created_at: string
          error: string | null
          event: string
          id: string
          installed: boolean | null
          platform: string | null
          resolved_route: string | null
          target_id: string | null
          target_type: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          campaign_id?: string | null
          created_at?: string
          error?: string | null
          event: string
          id?: string
          installed?: boolean | null
          platform?: string | null
          resolved_route?: string | null
          target_id?: string | null
          target_type: string
          user_agent?: string | null
        }
        Update: {
          admin_id?: string
          campaign_id?: string | null
          created_at?: string
          error?: string | null
          event?: string
          id?: string
          installed?: boolean | null
          platform?: string | null
          resolved_route?: string | null
          target_id?: string | null
          target_type?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deep_link_test_events_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "push_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_codes: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          currency: string | null
          ends_at: string | null
          id: string
          kind: Database["public"]["Enums"]["discount_kind"]
          max_uses: number | null
          min_subtotal_cents: number
          notes: string | null
          starts_at: string | null
          status: Database["public"]["Enums"]["store_entity_status"]
          updated_at: string
          used_count: number
          value: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          currency?: string | null
          ends_at?: string | null
          id?: string
          kind: Database["public"]["Enums"]["discount_kind"]
          max_uses?: number | null
          min_subtotal_cents?: number
          notes?: string | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["store_entity_status"]
          updated_at?: string
          used_count?: number
          value?: number
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          currency?: string | null
          ends_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["discount_kind"]
          max_uses?: number | null
          min_subtotal_cents?: number
          notes?: string | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["store_entity_status"]
          updated_at?: string
          used_count?: number
          value?: number
        }
        Relationships: []
      }
      dm_message_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dm_message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "dm_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      dm_messages: {
        Row: {
          body: string | null
          created_at: string
          deleted_at: string | null
          id: string
          kind: string
          media_duration_ms: number | null
          media_height: number | null
          media_mime: string | null
          media_url: string | null
          media_width: number | null
          reply_to_id: string | null
          sender_id: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          kind?: string
          media_duration_ms?: number | null
          media_height?: number | null
          media_mime?: string | null
          media_url?: string | null
          media_width?: number | null
          reply_to_id?: string | null
          sender_id: string
          thread_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          kind?: string
          media_duration_ms?: number | null
          media_height?: number | null
          media_mime?: string | null
          media_url?: string | null
          media_width?: number | null
          reply_to_id?: string | null
          sender_id?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dm_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "dm_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "dm_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      dm_reads: {
        Row: {
          last_read_at: string
          thread_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_read_at?: string
          thread_id: string
          user_id: string
        }
        Update: {
          last_read_at?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dm_reads_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "dm_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      dm_threads: {
        Row: {
          created_at: string
          id: string
          last_message_at: string
          user_a: string
          user_b: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string
          user_a: string
          user_b: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string
          user_a?: string
          user_b?: string
        }
        Relationships: []
      }
      dua_bookmarks: {
        Row: {
          created_at: string
          dua_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dua_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          dua_id?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      duas: {
        Row: {
          arabic: string
          audio_url: string | null
          category: string | null
          created_at: string
          id: string
          meaning: string | null
          slug: string
          title: string
          transliteration: string | null
        }
        ComputedFields: never
        Insert: {
          arabic: string
          audio_url?: string | null
          category?: string | null
          created_at?: string
          id?: string
          meaning?: string | null
          slug: string
          title: string
          transliteration?: string | null
        }
        Update: {
          arabic?: string
          audio_url?: string | null
          category?: string | null
          created_at?: string
          id?: string
          meaning?: string | null
          slug?: string
          title?: string
          transliteration?: string | null
        }
        Relationships: []
      }
      email_send_blocks: {
        Row: {
          context: NonNullable<Json>
          created_at: string
          id: string
          offending_value: string | null
          reason: string
          recipient_email: string | null
          template_name: string
        }
        ComputedFields: never
        Insert: {
          context?: NonNullable<Json>
          created_at?: string
          id?: string
          offending_value?: string | null
          reason: string
          recipient_email?: string | null
          template_name: string
        }
        Update: {
          context?: NonNullable<Json>
          created_at?: string
          id?: string
          offending_value?: string | null
          reason?: string
          recipient_email?: string | null
          template_name?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      eta_predictions: {
        Row: {
          accuracy_days: number | null
          actual_unlock_date: string | null
          created_at: string
          current_level: number
          current_xp: number
          id: string
          per_day_xp: number
          predicted_eta_days: number
          predicted_high_days: number | null
          predicted_low_days: number | null
          predicted_unlock_date: string
          recent_days: number
          recent_xp: number
          resolved_at: string | null
          reward_level: number
          user_id: string
          velocity_stddev: number | null
        }
        ComputedFields: never
        Insert: {
          accuracy_days?: number | null
          actual_unlock_date?: string | null
          created_at?: string
          current_level: number
          current_xp: number
          id?: string
          per_day_xp: number
          predicted_eta_days: number
          predicted_high_days?: number | null
          predicted_low_days?: number | null
          predicted_unlock_date: string
          recent_days: number
          recent_xp: number
          resolved_at?: string | null
          reward_level: number
          user_id: string
          velocity_stddev?: number | null
        }
        Update: {
          accuracy_days?: number | null
          actual_unlock_date?: string | null
          created_at?: string
          current_level?: number
          current_xp?: number
          id?: string
          per_day_xp?: number
          predicted_eta_days?: number
          predicted_high_days?: number | null
          predicted_low_days?: number | null
          predicted_unlock_date?: string
          recent_days?: number
          recent_xp?: number
          resolved_at?: string | null
          reward_level?: number
          user_id?: string
          velocity_stddev?: number | null
        }
        Relationships: []
      }
      fcm_sw_failures: {
        Row: {
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          meta: NonNullable<Json>
          platform: string
          retry_count: number
          stage: string
          sw_state: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          meta?: NonNullable<Json>
          platform?: string
          retry_count?: number
          stage: string
          sw_state?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          meta?: NonNullable<Json>
          platform?: string
          retry_count?: number
          stage?: string
          sw_state?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fcm_sw_failures_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      fcm_tokens: {
        Row: {
          created_at: string
          id: string
          last_seen_at: string
          platform: string
          token: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_seen_at?: string
          platform?: string
          token: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_seen_at?: string
          platform?: string
          token?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      fcm_topic_subscriptions: {
        Row: {
          created_at: string
          id: string
          token: string
          topic: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          token: string
          topic: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          token?: string
          topic?: string
          user_id?: string
        }
        Relationships: []
      }
      feature_flag_history: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          changed_by_email: string | null
          feature_key: string
          id: string
          next: Json | null
          previous: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          changed_by_email?: string | null
          feature_key: string
          id?: string
          next?: Json | null
          previous?: Json | null
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          changed_by_email?: string | null
          feature_key?: string
          id?: string
          next?: Json | null
          previous?: Json | null
        }
        Relationships: []
      }
      feature_flags: {
        Row: {
          enabled: boolean
          key: string
          message: string | null
          status: string
          title: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          key: string
          message?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          key?: string
          message?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      flex_club_representation_requests: {
        Row: {
          club_approved_at: string | null
          club_approved_by: string | null
          club_id: string
          created_at: string
          decided_note: string | null
          flex_player_id: string
          id: string
          organizer_approved_at: string | null
          organizer_approved_by: string | null
          requested_by: string
          state: Database["public"]["Enums"]["flex_representation_state"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_approved_at?: string | null
          club_approved_by?: string | null
          club_id: string
          created_at?: string
          decided_note?: string | null
          flex_player_id: string
          id?: string
          organizer_approved_at?: string | null
          organizer_approved_by?: string | null
          requested_by: string
          state?: Database["public"]["Enums"]["flex_representation_state"]
          updated_at?: string
        }
        Update: {
          club_approved_at?: string | null
          club_approved_by?: string | null
          club_id?: string
          created_at?: string
          decided_note?: string | null
          flex_player_id?: string
          id?: string
          organizer_approved_at?: string | null
          organizer_approved_by?: string | null
          requested_by?: string
          state?: Database["public"]["Enums"]["flex_representation_state"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "flex_club_representation_requests_club_approved_by_fkey"
            columns: ["club_approved_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "flex_club_representation_requests_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_club_representation_requests_flex_player_id_fkey"
            columns: ["flex_player_id"]
            isOneToOne: false
            referencedRelation: "flex_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_club_representation_requests_organizer_approved_by_fkey"
            columns: ["organizer_approved_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "flex_club_representation_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      flex_feed_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          match_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          match_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          match_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "flex_feed_reactions_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "flex_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_feed_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      flex_match_attendance: {
        Row: {
          attended_at: string
          match_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attended_at?: string
          match_id: string
          user_id: string
        }
        Update: {
          attended_at?: string
          match_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "flex_match_attendance_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "flex_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_match_attendance_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "flex_match_attendance_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      flex_match_results: {
        Row: {
          confirmed_at: string | null
          confirmed_by: string | null
          counter_sets: Json | null
          counter_winner_side: string | null
          dispute_note: string | null
          id: string
          match_format: string
          match_id: string
          reported_at: string
          reported_by: string
          result_deuce_format:
            | Database["public"]["Enums"]["flex_deuce_format"]
            | null
          sets: NonNullable<Json>
          status: string
          super_tiebreak_points_a: number | null
          super_tiebreak_points_b: number | null
          winner_side: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          counter_sets?: Json | null
          counter_winner_side?: string | null
          dispute_note?: string | null
          id?: string
          match_format?: string
          match_id: string
          reported_at?: string
          reported_by: string
          result_deuce_format?:
            | Database["public"]["Enums"]["flex_deuce_format"]
            | null
          sets: NonNullable<Json>
          status?: string
          super_tiebreak_points_a?: number | null
          super_tiebreak_points_b?: number | null
          winner_side: string
        }
        Update: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          counter_sets?: Json | null
          counter_winner_side?: string | null
          dispute_note?: string | null
          id?: string
          match_format?: string
          match_id?: string
          reported_at?: string
          reported_by?: string
          result_deuce_format?:
            | Database["public"]["Enums"]["flex_deuce_format"]
            | null
          sets?: NonNullable<Json>
          status?: string
          super_tiebreak_points_a?: number | null
          super_tiebreak_points_b?: number | null
          winner_side?: string
        }
        Relationships: [
          {
            foreignKeyName: "flex_match_results_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "flex_match_results_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_match_results_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "flex_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_match_results_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "flex_match_results_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      flex_match_scan_audit: {
        Row: {
          created_at: string
          id: string
          ip_address: string | null
          match_id: string
          outcome: string
          side: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ip_address?: string | null
          match_id: string
          outcome: string
          side: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ip_address?: string | null
          match_id?: string
          outcome?: string
          side?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "flex_match_scan_audit_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "flex_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      flex_match_secrets: {
        Row: {
          created_at: string
          issuer_geo_at: string | null
          issuer_lat: number | null
          issuer_lng: number | null
          match_id: string
          secret: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          issuer_geo_at?: string | null
          issuer_lat?: number | null
          issuer_lng?: number | null
          match_id: string
          secret: string
        }
        Update: {
          created_at?: string
          issuer_geo_at?: string | null
          issuer_lat?: number | null
          issuer_lng?: number | null
          match_id?: string
          secret?: string
        }
        Relationships: []
      }
      flex_matches: {
        Row: {
          created_at: string
          cross_division: boolean
          deuce_format: string
          division_id: string | null
          id: string
          partner_a_id: string | null
          partner_b_id: string | null
          qr_token: string | null
          qr_token_expires_at: string | null
          scheduled_at: string | null
          season_id: string
          session_id: string | null
          side_a_player_id: string
          side_a_scanned_at: string | null
          side_b_player_id: string
          side_b_scanned_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cross_division?: boolean
          deuce_format?: string
          division_id?: string | null
          id?: string
          partner_a_id?: string | null
          partner_b_id?: string | null
          qr_token?: string | null
          qr_token_expires_at?: string | null
          scheduled_at?: string | null
          season_id: string
          session_id?: string | null
          side_a_player_id: string
          side_a_scanned_at?: string | null
          side_b_player_id: string
          side_b_scanned_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          cross_division?: boolean
          deuce_format?: string
          division_id?: string | null
          id?: string
          partner_a_id?: string | null
          partner_b_id?: string | null
          qr_token?: string | null
          qr_token_expires_at?: string | null
          scheduled_at?: string | null
          season_id?: string
          session_id?: string | null
          side_a_player_id?: string
          side_a_scanned_at?: string | null
          side_b_player_id?: string
          side_b_scanned_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "flex_matches_division_id_fkey"
            columns: ["division_id"]
            isOneToOne: false
            referencedRelation: "league_divisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_matches_partner_a_id_fkey"
            columns: ["partner_a_id"]
            isOneToOne: false
            referencedRelation: "flex_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_matches_partner_b_id_fkey"
            columns: ["partner_b_id"]
            isOneToOne: false
            referencedRelation: "flex_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_matches_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_matches_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_matches_side_a_player_id_fkey"
            columns: ["side_a_player_id"]
            isOneToOne: false
            referencedRelation: "flex_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_matches_side_b_player_id_fkey"
            columns: ["side_b_player_id"]
            isOneToOne: false
            referencedRelation: "flex_players"
            referencedColumns: ["id"]
          },
        ]
      }
      flex_players: {
        Row: {
          club_id: string | null
          division_id: string | null
          id: string
          joined_at: string
          rating: number
          rating_deviation: number
          representation_status:
            | Database["public"]["Enums"]["flex_representation_state"]
            | null
          season_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          division_id?: string | null
          id?: string
          joined_at?: string
          rating?: number
          rating_deviation?: number
          representation_status?:
            | Database["public"]["Enums"]["flex_representation_state"]
            | null
          season_id: string
          status?: string
          user_id: string
        }
        Update: {
          club_id?: string | null
          division_id?: string | null
          id?: string
          joined_at?: string
          rating?: number
          rating_deviation?: number
          representation_status?:
            | Database["public"]["Enums"]["flex_representation_state"]
            | null
          season_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "flex_players_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_players_division_id_fkey"
            columns: ["division_id"]
            isOneToOne: false
            referencedRelation: "league_divisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_players_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_players_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "flex_players_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      flex_rating_history: {
        Row: {
          computed_at: string
          id: string
          match_id: string
          rating_after: number
          rating_before: number
          rd_after: number
          rd_before: number
          season_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          id?: string
          match_id: string
          rating_after: number
          rating_before: number
          rd_after: number
          rd_before: number
          season_id: string
          user_id: string
        }
        Update: {
          computed_at?: string
          id?: string
          match_id?: string
          rating_after?: number
          rating_before?: number
          rd_after?: number
          rd_before?: number
          season_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "flex_rating_history_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "flex_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_rating_history_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_rating_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "flex_rating_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      flex_scan_attempts: {
        Row: {
          actor: string
          attempted_at: string
          id: string
          match_id: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          attempted_at?: string
          id?: string
          match_id: string
        }
        Update: {
          actor?: string
          attempted_at?: string
          id?: string
          match_id?: string
        }
        Relationships: []
      }
      flex_scan_consumptions: {
        Row: {
          consumed_at: string
          match_id: string
          side: string
          step: number
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string
          match_id: string
          side: string
          step: number
        }
        Update: {
          consumed_at?: string
          match_id?: string
          side?: string
          step?: number
        }
        Relationships: []
      }
      flex_sport_config: {
        Row: {
          created_at: string
          deuce_format: string
          k_factor: number
          match_format: string
          scoring: NonNullable<Json>
          sport: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deuce_format?: string
          k_factor?: number
          match_format: string
          scoring: NonNullable<Json>
          sport: string
        }
        Update: {
          created_at?: string
          deuce_format?: string
          k_factor?: number
          match_format?: string
          scoring?: NonNullable<Json>
          sport?: string
        }
        Relationships: []
      }
      flex_standings: {
        Row: {
          division_id: string | null
          games_against: number
          games_for: number
          last_played_at: string | null
          league_points: number
          lost: number
          played: number
          season_id: string
          sets_against: number
          sets_for: number
          user_id: string
          won: number
        }
        ComputedFields: never
        Insert: {
          division_id?: string | null
          games_against?: number
          games_for?: number
          last_played_at?: string | null
          league_points?: number
          lost?: number
          played?: number
          season_id: string
          sets_against?: number
          sets_for?: number
          user_id: string
          won?: number
        }
        Update: {
          division_id?: string | null
          games_against?: number
          games_for?: number
          last_played_at?: string | null
          league_points?: number
          lost?: number
          played?: number
          season_id?: string
          sets_against?: number
          sets_for?: number
          user_id?: string
          won?: number
        }
        Relationships: [
          {
            foreignKeyName: "flex_standings_division_id_fkey"
            columns: ["division_id"]
            isOneToOne: false
            referencedRelation: "league_divisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_standings_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flex_standings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "flex_standings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          followee_id: string
          follower_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          followee_id: string
          follower_id: string
        }
        Update: {
          created_at?: string
          followee_id?: string
          follower_id?: string
        }
        Relationships: []
      }
      free_claims: {
        Row: {
          created_at: string
          email_hash: string | null
          id: string
          idempotency_key: string
          order_id: string
          product_id: string
          user_id: string | null
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_hash?: string | null
          id?: string
          idempotency_key: string
          order_id: string
          product_id: string
          user_id?: string | null
          variant_id: string
        }
        Update: {
          created_at?: string
          email_hash?: string | null
          id?: string
          idempotency_key?: string
          order_id?: string
          product_id?: string
          user_id?: string | null
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "free_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "free_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "free_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "free_claims_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "free_claims_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "free_claims_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "free_claims_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "free_claims_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      friendships: {
        Row: {
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          status: Database["public"]["Enums"]["friendship_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          addressee_id: string
          created_at?: string
          id?: string
          requester_id: string
          status?: Database["public"]["Enums"]["friendship_status"]
          updated_at?: string
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: string
          requester_id?: string
          status?: Database["public"]["Enums"]["friendship_status"]
          updated_at?: string
        }
        Relationships: []
      }
      gallery_albums: {
        Row: {
          album_type: string
          archived_at: string | null
          club_id: string | null
          cover_seed: string | null
          cover_url: string | null
          created_at: string
          created_by: string
          deleted_at: string | null
          description: string | null
          hidden_at: string | null
          id: string
          is_public: boolean
          purge_after: string | null
          session_id: string | null
          sponsor_id: string | null
          sport: string | null
          title: string
          updated_at: string
          visibility: Database["public"]["Enums"]["album_visibility"]
        }
        ComputedFields: never
        Insert: {
          album_type?: string
          archived_at?: string | null
          club_id?: string | null
          cover_seed?: string | null
          cover_url?: string | null
          created_at?: string
          created_by: string
          deleted_at?: string | null
          description?: string | null
          hidden_at?: string | null
          id?: string
          is_public?: boolean
          purge_after?: string | null
          session_id?: string | null
          sponsor_id?: string | null
          sport?: string | null
          title: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["album_visibility"]
        }
        Update: {
          album_type?: string
          archived_at?: string | null
          club_id?: string | null
          cover_seed?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          description?: string | null
          hidden_at?: string | null
          id?: string
          is_public?: boolean
          purge_after?: string | null
          session_id?: string | null
          sponsor_id?: string | null
          sport?: string | null
          title?: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["album_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "gallery_albums_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gallery_albums_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      gallery_comments: {
        Row: {
          body: string
          created_at: string
          id: string
          item_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          item_id: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          item_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gallery_comments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "gallery_items"
            referencedColumns: ["id"]
          },
        ]
      }
      gallery_items: {
        Row: {
          album_id: string
          caption: string | null
          created_at: string
          focal_x: number | null
          focal_y: number | null
          height: number | null
          id: string
          is_video: boolean
          storage_path: string | null
          tags: string[]
          uploader_id: string
          url: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          album_id: string
          caption?: string | null
          created_at?: string
          focal_x?: number | null
          focal_y?: number | null
          height?: number | null
          id?: string
          is_video?: boolean
          storage_path?: string | null
          tags?: string[]
          uploader_id: string
          url: string
          width?: number | null
        }
        Update: {
          album_id?: string
          caption?: string | null
          created_at?: string
          focal_x?: number | null
          focal_y?: number | null
          height?: number | null
          id?: string
          is_video?: boolean
          storage_path?: string | null
          tags?: string[]
          uploader_id?: string
          url?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "gallery_items_album_id_fkey"
            columns: ["album_id"]
            isOneToOne: false
            referencedRelation: "gallery_albums"
            referencedColumns: ["id"]
          },
        ]
      }
      gallery_likes: {
        Row: {
          created_at: string
          id: string
          item_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gallery_likes_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "gallery_items"
            referencedColumns: ["id"]
          },
        ]
      }
      gsc_snapshots: {
        Row: {
          by_city: NonNullable<Json>
          by_sport: NonNullable<Json>
          captured_for: string
          clicks: number
          created_at: string
          ctr: number
          id: string
          impressions: number
          position: number
          source: string
          top_pages: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          by_city?: NonNullable<Json>
          by_sport?: NonNullable<Json>
          captured_for: string
          clicks?: number
          created_at?: string
          ctr?: number
          id?: string
          impressions?: number
          position?: number
          source?: string
          top_pages?: NonNullable<Json>
        }
        Update: {
          by_city?: NonNullable<Json>
          by_sport?: NonNullable<Json>
          captured_for?: string
          clicks?: number
          created_at?: string
          ctr?: number
          id?: string
          impressions?: number
          position?: number
          source?: string
          top_pages?: NonNullable<Json>
        }
        Relationships: []
      }
      health_alerts: {
        Row: {
          detail: NonNullable<Json>
          first_seen_at: string
          id: string
          kind: string
          last_seen_at: string
          occurrences: number
          ref_key: string
          resolved_at: string | null
          severity: string
          title: string
        }
        ComputedFields: never
        Insert: {
          detail?: NonNullable<Json>
          first_seen_at?: string
          id?: string
          kind: string
          last_seen_at?: string
          occurrences?: number
          ref_key: string
          resolved_at?: string | null
          severity?: string
          title: string
        }
        Update: {
          detail?: NonNullable<Json>
          first_seen_at?: string
          id?: string
          kind?: string
          last_seen_at?: string
          occurrences?: number
          ref_key?: string
          resolved_at?: string | null
          severity?: string
          title?: string
        }
        Relationships: []
      }
      health_bundle_log: {
        Row: {
          bundle_hash: string
          first_seen_at: string
          last_seen_at: string
        }
        ComputedFields: never
        Insert: {
          bundle_hash: string
          first_seen_at?: string
          last_seen_at?: string
        }
        Update: {
          bundle_hash?: string
          first_seen_at?: string
          last_seen_at?: string
        }
        Relationships: []
      }
      health_daily: {
        Row: {
          auth_failures: number | null
          bundle_hash: string | null
          captured_at: string
          day: string
          errors_by_source: NonNullable<Json>
          errors_total: number
          http_status: number | null
          orders: number
          payment_attempts: number
          payments: number
          sessions_cancelled: number
          sessions_created: number
          signins_total: number | null
          signups_completed_onboarding: number
          signups_stalled: number
          signups_total: number
          site_up: boolean | null
        }
        ComputedFields: never
        Insert: {
          auth_failures?: number | null
          bundle_hash?: string | null
          captured_at?: string
          day: string
          errors_by_source?: NonNullable<Json>
          errors_total?: number
          http_status?: number | null
          orders?: number
          payment_attempts?: number
          payments?: number
          sessions_cancelled?: number
          sessions_created?: number
          signins_total?: number | null
          signups_completed_onboarding?: number
          signups_stalled?: number
          signups_total?: number
          site_up?: boolean | null
        }
        Update: {
          auth_failures?: number | null
          bundle_hash?: string | null
          captured_at?: string
          day?: string
          errors_by_source?: NonNullable<Json>
          errors_total?: number
          http_status?: number | null
          orders?: number
          payment_attempts?: number
          payments?: number
          sessions_cancelled?: number
          sessions_created?: number
          signins_total?: number | null
          signups_completed_onboarding?: number
          signups_stalled?: number
          signups_total?: number
          site_up?: boolean | null
        }
        Relationships: []
      }
      hitpay_secret_meta: {
        Row: {
          last4: string | null
          set_at: string
          set_by: string | null
          slot: string
        }
        ComputedFields: never
        Insert: {
          last4?: string | null
          set_at?: string
          set_by?: string | null
          slot: string
        }
        Update: {
          last4?: string | null
          set_at?: string
          set_by?: string | null
          slot?: string
        }
        Relationships: []
      }
      hitpay_settings: {
        Row: {
          domain_rules: NonNullable<Json>
          duitnow_account_name: string | null
          duitnow_account_number: string | null
          duitnow_enabled: boolean
          duitnow_qr_image_url: string | null
          duitnow_qr_merchant_name: string | null
          duitnow_qr_verified_at: string | null
          hitpay_enabled: boolean
          id: number
          live_webhook_url: string | null
          mode: string
          sandbox_webhook_url: string | null
          updated_at: string
          updated_by: string | null
          whatsapp_enabled: boolean
          whatsapp_number: string | null
          _payment_duitnow_ready_v2: boolean | null
          _payment_whatsapp_ready_v2: boolean | null
        }
        ComputedFields:
          | "_payment_duitnow_ready_v2"
          | "_payment_whatsapp_ready_v2"
        Insert: {
          domain_rules?: NonNullable<Json>
          duitnow_account_name?: string | null
          duitnow_account_number?: string | null
          duitnow_enabled?: boolean
          duitnow_qr_image_url?: string | null
          duitnow_qr_merchant_name?: string | null
          duitnow_qr_verified_at?: string | null
          hitpay_enabled?: boolean
          id?: number
          live_webhook_url?: string | null
          mode?: string
          sandbox_webhook_url?: string | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_enabled?: boolean
          whatsapp_number?: string | null
        }
        Update: {
          domain_rules?: NonNullable<Json>
          duitnow_account_name?: string | null
          duitnow_account_number?: string | null
          duitnow_enabled?: boolean
          duitnow_qr_image_url?: string | null
          duitnow_qr_merchant_name?: string | null
          duitnow_qr_verified_at?: string | null
          hitpay_enabled?: boolean
          id?: number
          live_webhook_url?: string | null
          mode?: string
          sandbox_webhook_url?: string | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_enabled?: boolean
          whatsapp_number?: string | null
        }
        Relationships: []
      }
      hitpay_webhook_events: {
        Row: {
          event_type: string
          id: string
          payment_request_id: string
          raw_payload: Json | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          event_type: string
          id?: string
          payment_request_id: string
          raw_payload?: Json | null
          received_at?: string
        }
        Update: {
          event_type?: string
          id?: string
          payment_request_id?: string
          raw_payload?: Json | null
          received_at?: string
        }
        Relationships: []
      }
      honours_ledger: {
        Row: {
          created_at: string
          delta: number
          id: string
          metadata: Json | null
          migrated_from_xp_event_id: string | null
          reason: string
          ref_id: string
          ref_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delta: number
          id?: string
          metadata?: Json | null
          migrated_from_xp_event_id?: string | null
          reason: string
          ref_id: string
          ref_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          delta?: number
          id?: string
          metadata?: Json | null
          migrated_from_xp_event_id?: string | null
          reason?: string
          ref_id?: string
          ref_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "honours_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "honours_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      host_session_templates: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          id: string
          sport: string
          title: string
          updated_at: string
          user_id: string
          venue_name: string | null
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          sport?: string
          title: string
          updated_at?: string
          user_id: string
          venue_name?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          sport?: string
          title?: string
          updated_at?: string
          user_id?: string
          venue_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "host_session_templates_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      invite_short_codes: {
        Row: {
          club_id: string | null
          code_hash: string
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          kind: string
          max_uses: number
          revoked_at: string | null
          session_id: string | null
          signature: string
          uses: number
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          code_hash: string
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          kind?: string
          max_uses?: number
          revoked_at?: string | null
          session_id?: string | null
          signature: string
          uses?: number
        }
        Update: {
          club_id?: string | null
          code_hash?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          kind?: string
          max_uses?: number
          revoked_at?: string | null
          session_id?: string | null
          signature?: string
          uses?: number
        }
        Relationships: [
          {
            foreignKeyName: "invite_short_codes_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      leaderboard_entries: {
        Row: {
          board_type: string
          computed_at: string
          period: string
          prev_rank: number | null
          rank: number
          scope_type: string
          scope_value: string
          score: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          board_type: string
          computed_at?: string
          period: string
          prev_rank?: number | null
          rank: number
          scope_type: string
          scope_value: string
          score?: number
          user_id: string
        }
        Update: {
          board_type?: string
          computed_at?: string
          period?: string
          prev_rank?: number | null
          rank?: number
          scope_type?: string
          scope_value?: string
          score?: number
          user_id?: string
        }
        Relationships: []
      }
      league_conduct_acceptances: {
        Row: {
          accepted_at: string
          id: string
          season_id: string
          user_id: string
          version_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          id?: string
          season_id: string
          user_id: string
          version_hash: string
        }
        Update: {
          accepted_at?: string
          id?: string
          season_id?: string
          user_id?: string
          version_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_conduct_acceptances_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_conduct_acceptances_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      league_divisions: {
        Row: {
          code: string
          created_at: string
          gender_restriction: string | null
          id: string
          league_id: string
          max_rating: number | null
          min_rating: number | null
          name: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          gender_restriction?: string | null
          id?: string
          league_id: string
          max_rating?: number | null
          min_rating?: number | null
          name: string
          sort?: number
        }
        Update: {
          code?: string
          created_at?: string
          gender_restriction?: string | null
          id?: string
          league_id?: string
          max_rating?: number | null
          min_rating?: number | null
          name?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "league_divisions_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
        ]
      }
      league_fixture_media: {
        Row: {
          added_by: string
          created_at: string
          fixture_id: string
          id: string
          is_published: boolean
          kind: string
          label: string
          url: string
        }
        ComputedFields: never
        Insert: {
          added_by: string
          created_at?: string
          fixture_id: string
          id?: string
          is_published?: boolean
          kind: string
          label: string
          url: string
        }
        Update: {
          added_by?: string
          created_at?: string
          fixture_id?: string
          id?: string
          is_published?: boolean
          kind?: string
          label?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_fixture_media_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_fixture_media_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "league_fixtures"
            referencedColumns: ["id"]
          },
        ]
      }
      league_fixture_squads: {
        Row: {
          created_at: string
          fixture_id: string
          id: string
          is_starter: boolean
          team_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fixture_id: string
          id?: string
          is_starter?: boolean
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          fixture_id?: string
          id?: string
          is_starter?: boolean
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_fixture_squads_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "league_fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixture_squads_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "league_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixture_squads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      league_fixtures: {
        Row: {
          away_score: number | null
          away_sheet_confirmed_at: string | null
          away_sheet_confirmed_by: string | null
          away_squad_locked_at: string | null
          away_team_id: string
          created_at: string
          home_score: number | null
          home_sheet_confirmed_at: string | null
          home_sheet_confirmed_by: string | null
          home_squad_locked_at: string | null
          home_team_id: string
          id: string
          postpone_decided_at: string | null
          postpone_decided_by: string | null
          postpone_decision: string | null
          postpone_reason: string | null
          postpone_requested_at: string | null
          postpone_requested_by: string | null
          round: number
          scheduled_at: string | null
          season_id: string
          session_id: string | null
          sheet_dispute_note: string | null
          sheet_disputed_at: string | null
          sheet_disputed_by: string | null
          sheet_status: Database["public"]["Enums"]["league_sheet_status"]
          sheet_submitted_at: string | null
          sheet_submitted_by: string | null
          status: Database["public"]["Enums"]["league_fixture_status"]
          updated_at: string
          void_reason: string | null
        }
        ComputedFields: never
        Insert: {
          away_score?: number | null
          away_sheet_confirmed_at?: string | null
          away_sheet_confirmed_by?: string | null
          away_squad_locked_at?: string | null
          away_team_id: string
          created_at?: string
          home_score?: number | null
          home_sheet_confirmed_at?: string | null
          home_sheet_confirmed_by?: string | null
          home_squad_locked_at?: string | null
          home_team_id: string
          id?: string
          postpone_decided_at?: string | null
          postpone_decided_by?: string | null
          postpone_decision?: string | null
          postpone_reason?: string | null
          postpone_requested_at?: string | null
          postpone_requested_by?: string | null
          round?: number
          scheduled_at?: string | null
          season_id: string
          session_id?: string | null
          sheet_dispute_note?: string | null
          sheet_disputed_at?: string | null
          sheet_disputed_by?: string | null
          sheet_status?: Database["public"]["Enums"]["league_sheet_status"]
          sheet_submitted_at?: string | null
          sheet_submitted_by?: string | null
          status?: Database["public"]["Enums"]["league_fixture_status"]
          updated_at?: string
          void_reason?: string | null
        }
        Update: {
          away_score?: number | null
          away_sheet_confirmed_at?: string | null
          away_sheet_confirmed_by?: string | null
          away_squad_locked_at?: string | null
          away_team_id?: string
          created_at?: string
          home_score?: number | null
          home_sheet_confirmed_at?: string | null
          home_sheet_confirmed_by?: string | null
          home_squad_locked_at?: string | null
          home_team_id?: string
          id?: string
          postpone_decided_at?: string | null
          postpone_decided_by?: string | null
          postpone_decision?: string | null
          postpone_reason?: string | null
          postpone_requested_at?: string | null
          postpone_requested_by?: string | null
          round?: number
          scheduled_at?: string | null
          season_id?: string
          session_id?: string | null
          sheet_dispute_note?: string | null
          sheet_disputed_at?: string | null
          sheet_disputed_by?: string | null
          sheet_status?: Database["public"]["Enums"]["league_sheet_status"]
          sheet_submitted_at?: string | null
          sheet_submitted_by?: string | null
          status?: Database["public"]["Enums"]["league_fixture_status"]
          updated_at?: string
          void_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "league_fixtures_away_sheet_confirmed_by_fkey"
            columns: ["away_sheet_confirmed_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_fixtures_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "league_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixtures_home_sheet_confirmed_by_fkey"
            columns: ["home_sheet_confirmed_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_fixtures_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "league_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixtures_postpone_decided_by_fkey"
            columns: ["postpone_decided_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_fixtures_postpone_requested_by_fkey"
            columns: ["postpone_requested_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_fixtures_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixtures_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_fixtures_sheet_disputed_by_fkey"
            columns: ["sheet_disputed_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_fixtures_sheet_submitted_by_fkey"
            columns: ["sheet_submitted_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      league_match_events: {
        Row: {
          created_at: string
          created_by: string | null
          fixture_id: string
          id: string
          kind: Database["public"]["Enums"]["league_match_event_kind"]
          minute: number | null
          note: string | null
          team_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          fixture_id: string
          id?: string
          kind: Database["public"]["Enums"]["league_match_event_kind"]
          minute?: number | null
          note?: string | null
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          fixture_id?: string
          id?: string
          kind?: Database["public"]["Enums"]["league_match_event_kind"]
          minute?: number | null
          note?: string | null
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_match_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_match_events_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "league_fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_match_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "league_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_match_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      league_mvp_votes: {
        Row: {
          candidate_user_id: string
          created_at: string
          fixture_id: string
          id: string
          updated_at: string
          voter_id: string
        }
        ComputedFields: never
        Insert: {
          candidate_user_id: string
          created_at?: string
          fixture_id: string
          id?: string
          updated_at?: string
          voter_id: string
        }
        Update: {
          candidate_user_id?: string
          created_at?: string
          fixture_id?: string
          id?: string
          updated_at?: string
          voter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_mvp_votes_candidate_user_id_fkey"
            columns: ["candidate_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_mvp_votes_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "league_fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_mvp_votes_voter_id_fkey"
            columns: ["voter_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      league_season_celebrations: {
        Row: {
          created_at: string
          id: string
          kind: string
          league_id: string
          payload: NonNullable<Json>
          season_id: string
          team_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          league_id: string
          payload?: NonNullable<Json>
          season_id: string
          team_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          league_id?: string
          payload?: NonNullable<Json>
          season_id?: string
          team_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_season_celebrations_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_season_celebrations_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_season_celebrations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "league_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_season_celebrations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      league_seasons: {
        Row: {
          code_of_conduct_md: string | null
          created_at: string
          currency: string
          ends_at: string | null
          entry_fee_cents: number
          id: string
          is_hidden: boolean
          league_id: string
          max_teams: number
          name: string
          registration_open: boolean
          starts_at: string | null
          status: Database["public"]["Enums"]["league_season_status"]
          tiebreak_version: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code_of_conduct_md?: string | null
          created_at?: string
          currency?: string
          ends_at?: string | null
          entry_fee_cents?: number
          id?: string
          is_hidden?: boolean
          league_id: string
          max_teams?: number
          name: string
          registration_open?: boolean
          starts_at?: string | null
          status?: Database["public"]["Enums"]["league_season_status"]
          tiebreak_version?: string
          updated_at?: string
        }
        Update: {
          code_of_conduct_md?: string | null
          created_at?: string
          currency?: string
          ends_at?: string | null
          entry_fee_cents?: number
          id?: string
          is_hidden?: boolean
          league_id?: string
          max_teams?: number
          name?: string
          registration_open?: boolean
          starts_at?: string | null
          status?: Database["public"]["Enums"]["league_season_status"]
          tiebreak_version?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_seasons_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
        ]
      }
      league_staff_grants: {
        Row: {
          created_at: string
          expires_at: string | null
          granted_by: string
          id: string
          league_id: string
          revoked_at: string | null
          stages: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string | null
          granted_by: string
          id?: string
          league_id: string
          revoked_at?: string | null
          stages: string[]
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          granted_by?: string
          id?: string
          league_id?: string
          revoked_at?: string | null
          stages?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_staff_grants_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_staff_grants_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_staff_grants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      league_standings: {
        Row: {
          drawn: number
          goals_against: number
          goals_for: number
          lost: number
          played: number
          points: number
          season_id: string
          team_id: string
          updated_at: string
          won: number
        }
        ComputedFields: never
        Insert: {
          drawn?: number
          goals_against?: number
          goals_for?: number
          lost?: number
          played?: number
          points?: number
          season_id: string
          team_id: string
          updated_at?: string
          won?: number
        }
        Update: {
          drawn?: number
          goals_against?: number
          goals_for?: number
          lost?: number
          played?: number
          points?: number
          season_id?: string
          team_id?: string
          updated_at?: string
          won?: number
        }
        Relationships: [
          {
            foreignKeyName: "league_standings_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_standings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "league_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      league_standings_snapshot: {
        Row: {
          actor_id: string | null
          id: string
          ordering_version: string
          reason: string
          rows: NonNullable<Json>
          season_id: string
          taken_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          id?: string
          ordering_version?: string
          reason: string
          rows?: NonNullable<Json>
          season_id: string
          taken_at?: string
        }
        Update: {
          actor_id?: string | null
          id?: string
          ordering_version?: string
          reason?: string
          rows?: NonNullable<Json>
          season_id?: string
          taken_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_standings_snapshot_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_standings_snapshot_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_standings_snapshot_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      league_team_players: {
        Row: {
          added_by: string | null
          created_at: string
          id: string
          position: string | null
          shirt_number: number | null
          team_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          id?: string
          position?: string | null
          shirt_number?: number | null
          team_id: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          id?: string
          position?: string | null
          shirt_number?: number | null
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_team_players_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_team_players_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "league_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_team_players_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      league_teams: {
        Row: {
          amount_cents: number
          approved_at: string | null
          approved_by: string | null
          captain_user_id: string
          club_id: string | null
          created_at: string
          currency: string | null
          discount_pct: number
          discount_source_tier: string | null
          featured: boolean
          id: string
          name: string
          payment_method: string | null
          payment_ref: string | null
          season_id: string
          status: Database["public"]["Enums"]["league_team_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          approved_at?: string | null
          approved_by?: string | null
          captain_user_id: string
          club_id?: string | null
          created_at?: string
          currency?: string | null
          discount_pct?: number
          discount_source_tier?: string | null
          featured?: boolean
          id?: string
          name: string
          payment_method?: string | null
          payment_ref?: string | null
          season_id: string
          status?: Database["public"]["Enums"]["league_team_status"]
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          approved_at?: string | null
          approved_by?: string | null
          captain_user_id?: string
          club_id?: string | null
          created_at?: string
          currency?: string | null
          discount_pct?: number
          discount_source_tier?: string | null
          featured?: boolean
          id?: string
          name?: string
          payment_method?: string | null
          payment_ref?: string | null
          season_id?: string
          status?: Database["public"]["Enums"]["league_team_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "league_teams_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_teams_captain_user_id_fkey"
            columns: ["captain_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "league_teams_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "league_teams_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      leagues: {
        Row: {
          city: string | null
          club_id: string | null
          commission_rate_bps: number | null
          created_at: string
          description: string | null
          format: string
          id: string
          is_hidden: boolean
          logo_url: string | null
          name: string
          organizer_id: string
          organizer_user_id: string | null
          play_format: string | null
          region: string | null
          review_note: string | null
          review_status: Database["public"]["Enums"]["competition_review_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          slug: string
          sport: string
          sport_config: NonNullable<Json>
          status: Database["public"]["Enums"]["league_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          club_id?: string | null
          commission_rate_bps?: number | null
          created_at?: string
          description?: string | null
          format?: string
          id?: string
          is_hidden?: boolean
          logo_url?: string | null
          name: string
          organizer_id: string
          organizer_user_id?: string | null
          play_format?: string | null
          region?: string | null
          review_note?: string | null
          review_status?: Database["public"]["Enums"]["competition_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          slug: string
          sport: string
          sport_config?: NonNullable<Json>
          status?: Database["public"]["Enums"]["league_status"]
          updated_at?: string
        }
        Update: {
          city?: string | null
          club_id?: string | null
          commission_rate_bps?: number | null
          created_at?: string
          description?: string | null
          format?: string
          id?: string
          is_hidden?: boolean
          logo_url?: string | null
          name?: string
          organizer_id?: string
          organizer_user_id?: string | null
          play_format?: string | null
          region?: string | null
          review_note?: string | null
          review_status?: Database["public"]["Enums"]["competition_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          slug?: string
          sport?: string
          sport_config?: NonNullable<Json>
          status?: Database["public"]["Enums"]["league_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leagues_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leagues_organizer_id_fkey"
            columns: ["organizer_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "leagues_organizer_user_id_fkey"
            columns: ["organizer_user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "leagues_organizer_user_id_fkey"
            columns: ["organizer_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leagues_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "leagues_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      les_payment_attempts: {
        Row: {
          created_at: string
          id: string
          mode: string
          order_id: string
          provider_ref: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mode: string
          order_id: string
          provider_ref?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          mode?: string
          order_id?: string
          provider_ref?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      les_shipping_rates: {
        Row: {
          created_at: string
          currency: string
          free_above_cents: number | null
          id: string
          label: string | null
          rate_cents: number
          region: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          free_above_cents?: number | null
          id?: string
          label?: string | null
          rate_cents?: number
          region: string
        }
        Update: {
          created_at?: string
          currency?: string
          free_above_cents?: number | null
          id?: string
          label?: string | null
          rate_cents?: number
          region?: string
        }
        Relationships: []
      }
      les_store_settings: {
        Row: {
          is_public: boolean
          key: string
          updated_at: string
          updated_by: string | null
          value: Json | null
        }
        ComputedFields: never
        Insert: {
          is_public?: boolean
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: Json | null
        }
        Update: {
          is_public?: boolean
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json | null
        }
        Relationships: []
      }
      marketing_email_consent: {
        Row: {
          opted_in: boolean
          opted_in_at: string | null
          unsubscribed_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          opted_in?: boolean
          opted_in_at?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          opted_in?: boolean
          opted_in_at?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_email_consent_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      marketing_email_deliveries: {
        Row: {
          campaign_id: string
          created_at: string
          error_code: string | null
          id: string
          provider_message_id: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          error_code?: string | null
          id?: string
          provider_message_id?: string | null
          status: string
          user_id: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          error_code?: string | null
          id?: string
          provider_message_id?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_email_deliveries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      mcp_confirm_token_uses: {
        Row: {
          actor_id: string
          campaign_id: string | null
          nonce: string
          tool: string
          used_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          campaign_id?: string | null
          nonce: string
          tool: string
          used_at?: string
        }
        Update: {
          actor_id?: string
          campaign_id?: string | null
          nonce?: string
          tool?: string
          used_at?: string
        }
        Relationships: []
      }
      mcp_tool_calls: {
        Row: {
          args_hash: string | null
          created_at: string
          duration_ms: number | null
          error_code: string | null
          error_message: string | null
          id: string
          ok: boolean
          rate_limited: boolean
          reason: string | null
          tool: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          args_hash?: string | null
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          error_message?: string | null
          id?: string
          ok?: boolean
          rate_limited?: boolean
          reason?: string | null
          tool: string
          user_id?: string | null
        }
        Update: {
          args_hash?: string | null
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          error_message?: string | null
          id?: string
          ok?: boolean
          rate_limited?: boolean
          reason?: string | null
          tool?: string
          user_id?: string | null
        }
        Relationships: []
      }
      membership_billing_events: {
        Row: {
          event_id: string
          event_type: string | null
          id: string
          payload: Json | null
          processed_at: string
          provider: Database["public"]["Enums"]["membership_provider"]
          provider_ref: string | null
          provider_time: string | null
          receipt_sent_at: string | null
          tier: Database["public"]["Enums"]["membership_tier"] | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          event_id: string
          event_type?: string | null
          id?: string
          payload?: Json | null
          processed_at?: string
          provider?: Database["public"]["Enums"]["membership_provider"]
          provider_ref?: string | null
          provider_time?: string | null
          receipt_sent_at?: string | null
          tier?: Database["public"]["Enums"]["membership_tier"] | null
          user_id?: string | null
        }
        Update: {
          event_id?: string
          event_type?: string | null
          id?: string
          payload?: Json | null
          processed_at?: string
          provider?: Database["public"]["Enums"]["membership_provider"]
          provider_ref?: string | null
          provider_time?: string | null
          receipt_sent_at?: string | null
          tier?: Database["public"]["Enums"]["membership_tier"] | null
          user_id?: string | null
        }
        Relationships: []
      }
      membership_billing_intents: {
        Row: {
          amount_cents: number
          checkout_url: string | null
          created_at: string
          currency: string
          cycle: string
          id: string
          payment_mode: string | null
          provider: Database["public"]["Enums"]["membership_provider"]
          provider_creation_started_at: string | null
          provider_creation_state: string | null
          provider_creation_token: string | null
          provider_outcome_proven_absent: boolean
          provider_ref: string | null
          recurring_billing_id: string | null
          status: string
          tier: Database["public"]["Enums"]["membership_tier"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          checkout_url?: string | null
          created_at?: string
          currency?: string
          cycle: string
          id?: string
          payment_mode?: string | null
          provider?: Database["public"]["Enums"]["membership_provider"]
          provider_creation_started_at?: string | null
          provider_creation_state?: string | null
          provider_creation_token?: string | null
          provider_outcome_proven_absent?: boolean
          provider_ref?: string | null
          recurring_billing_id?: string | null
          status?: string
          tier: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          checkout_url?: string | null
          created_at?: string
          currency?: string
          cycle?: string
          id?: string
          payment_mode?: string | null
          provider?: Database["public"]["Enums"]["membership_provider"]
          provider_creation_started_at?: string | null
          provider_creation_state?: string | null
          provider_creation_token?: string | null
          provider_outcome_proven_absent?: boolean
          provider_ref?: string | null
          recurring_billing_id?: string | null
          status?: string
          tier?: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_billing_intents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      membership_cancel_operations_v2: {
        Row: {
          confirmed_at: string | null
          id: string
          intent_id: string
          payment_mode: string
          started_at: string
          state: string
          subscription_id: string
          tier: Database["public"]["Enums"]["membership_tier"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          id?: string
          intent_id: string
          payment_mode: string
          started_at?: string
          state?: string
          subscription_id: string
          tier: Database["public"]["Enums"]["membership_tier"]
          user_id: string
        }
        Update: {
          confirmed_at?: string | null
          id?: string
          intent_id?: string
          payment_mode?: string
          started_at?: string
          state?: string
          subscription_id?: string
          tier?: Database["public"]["Enums"]["membership_tier"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_cancel_operations_v2_intent_id_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "membership_billing_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_charge_receipts_v2: {
        Row: {
          amount_cents: number
          charge_id: string
          currency: string
          event_id: string | null
          failure_at: string | null
          intent_id: string
          paid_at: string | null
          payment_mode: string
          phase: string | null
          subscription_id: string
          tier: Database["public"]["Enums"]["membership_tier"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          charge_id: string
          currency: string
          event_id?: string | null
          failure_at?: string | null
          intent_id: string
          paid_at?: string | null
          payment_mode: string
          phase?: string | null
          subscription_id: string
          tier: Database["public"]["Enums"]["membership_tier"]
          user_id: string
        }
        Update: {
          amount_cents?: number
          charge_id?: string
          currency?: string
          event_id?: string | null
          failure_at?: string | null
          intent_id?: string
          paid_at?: string | null
          payment_mode?: string
          phase?: string | null
          subscription_id?: string
          tier?: Database["public"]["Enums"]["membership_tier"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_charge_receipts_v2_intent_id_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "membership_billing_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_checkout_failures: {
        Row: {
          created_at: string
          error_code: string
          id: string
          intent_id: string | null
          payment_mode: string | null
          provider_reference: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_code: string
          id?: string
          intent_id?: string | null
          payment_mode?: string | null
          provider_reference?: string | null
        }
        Update: {
          created_at?: string
          error_code?: string
          id?: string
          intent_id?: string | null
          payment_mode?: string | null
          provider_reference?: string | null
        }
        Relationships: []
      }
      membership_grant_conversions: {
        Row: {
          converted_at: string
          evidence_event_id: string | null
          from_provider: string
          from_ref: string | null
          grant_id: string | null
          id: string
          membership_id: string
          reason: string
          tier: Database["public"]["Enums"]["membership_tier"]
          to_provider: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          converted_at?: string
          evidence_event_id?: string | null
          from_provider: string
          from_ref?: string | null
          grant_id?: string | null
          id?: string
          membership_id: string
          reason: string
          tier: Database["public"]["Enums"]["membership_tier"]
          to_provider?: string
          user_id: string
        }
        Update: {
          converted_at?: string
          evidence_event_id?: string | null
          from_provider?: string
          from_ref?: string | null
          grant_id?: string | null
          id?: string
          membership_id?: string
          reason?: string
          tier?: Database["public"]["Enums"]["membership_tier"]
          to_provider?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_grant_conversions_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "membership_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_grant_conversions_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: true
            referencedRelation: "memberships"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_grant_events: {
        Row: {
          actor_id: string | null
          at: string
          detail: NonNullable<Json>
          event_type: string
          grant_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          event_type: string
          grant_id: string
          id?: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          event_type?: string
          grant_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_grant_events_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "membership_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_grants: {
        Row: {
          converted_from_provider: string | null
          expires_at: string
          granted_at: string
          granted_by: string | null
          id: string
          idempotency_key: string | null
          kind: string
          membership_id: string
          note_internal: string | null
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          source_event_id: string | null
          starts_at: string
          tier: Database["public"]["Enums"]["membership_tier"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          converted_from_provider?: string | null
          expires_at: string
          granted_at?: string
          granted_by?: string | null
          id?: string
          idempotency_key?: string | null
          kind: string
          membership_id: string
          note_internal?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          source_event_id?: string | null
          starts_at: string
          tier: Database["public"]["Enums"]["membership_tier"]
          user_id: string
        }
        Update: {
          converted_from_provider?: string | null
          expires_at?: string
          granted_at?: string
          granted_by?: string | null
          id?: string
          idempotency_key?: string | null
          kind?: string
          membership_id?: string
          note_internal?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          source_event_id?: string | null
          starts_at?: string
          tier?: Database["public"]["Enums"]["membership_tier"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_grants_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "membership_grants_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: true
            referencedRelation: "memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_grants_revoked_by_fkey"
            columns: ["revoked_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "membership_grants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      membership_provider_subscriptions: {
        Row: {
          created_at: string
          id: string
          intent_id: string | null
          notes: string | null
          recurring_billing_id: string
          status: string
          superseded_at: string | null
          superseded_by: string | null
          tier: Database["public"]["Enums"]["membership_tier"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          intent_id?: string | null
          notes?: string | null
          recurring_billing_id: string
          status?: string
          superseded_at?: string | null
          superseded_by?: string | null
          tier: Database["public"]["Enums"]["membership_tier"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          intent_id?: string | null
          notes?: string | null
          recurring_billing_id?: string
          status?: string
          superseded_at?: string | null
          superseded_by?: string | null
          tier?: Database["public"]["Enums"]["membership_tier"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_provider_subscriptions_intent_id_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "membership_billing_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_tiers: {
        Row: {
          active: boolean
          created_at: string
          currency: string
          features: NonNullable<Json>
          hitpay_plan_monthly_id: string | null
          hitpay_plan_yearly_id: string | null
          id: string
          price_monthly_cents: number
          price_yearly_cents: number
          tier: Database["public"]["Enums"]["membership_tier"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          currency?: string
          features?: NonNullable<Json>
          hitpay_plan_monthly_id?: string | null
          hitpay_plan_yearly_id?: string | null
          id?: string
          price_monthly_cents?: number
          price_yearly_cents?: number
          tier: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          currency?: string
          features?: NonNullable<Json>
          hitpay_plan_monthly_id?: string | null
          hitpay_plan_yearly_id?: string | null
          id?: string
          price_monthly_cents?: number
          price_yearly_cents?: number
          tier?: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
        }
        Relationships: []
      }
      membership_trial_redemptions: {
        Row: {
          converted_at: string
          email: string
          email_key: string
          grant_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          converted_at?: string
          email: string
          email_key: string
          grant_id?: string | null
          user_id: string
        }
        Update: {
          converted_at?: string
          email?: string
          email_key?: string
          grant_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_trial_redemptions_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "membership_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_trial_redemptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      memberships: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          ended_notified_period_end: string | null
          id: string
          payment_mode: string | null
          period_end: string | null
          period_start: string
          provider: Database["public"]["Enums"]["membership_provider"]
          provider_ref: string | null
          recurring_billing_id: string | null
          renewal_reminder_period_end: string | null
          status: Database["public"]["Enums"]["membership_status"]
          tier: Database["public"]["Enums"]["membership_tier"]
          updated_at: string
          user_id: string
          _membership_grant_active_v1: boolean | null
          _membership_real_payment_v1: boolean | null
          _membership_real_payment_v1_base: boolean | null
        }
        ComputedFields:
          | "_membership_grant_active_v1"
          | "_membership_real_payment_v1"
          | "_membership_real_payment_v1_base"
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          ended_notified_period_end?: string | null
          id?: string
          payment_mode?: string | null
          period_end?: string | null
          period_start?: string
          provider?: Database["public"]["Enums"]["membership_provider"]
          provider_ref?: string | null
          recurring_billing_id?: string | null
          renewal_reminder_period_end?: string | null
          status?: Database["public"]["Enums"]["membership_status"]
          tier: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          ended_notified_period_end?: string | null
          id?: string
          payment_mode?: string | null
          period_end?: string | null
          period_start?: string
          provider?: Database["public"]["Enums"]["membership_provider"]
          provider_ref?: string | null
          recurring_billing_id?: string | null
          renewal_reminder_period_end?: string | null
          status?: Database["public"]["Enums"]["membership_status"]
          tier?: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      mvp_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          ai_suggested: boolean
          award_id: string | null
          category: Database["public"]["Enums"]["mvp_category"] | null
          created_at: string
          id: string
          metadata: NonNullable<Json>
          reason: string | null
          session_id: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          ai_suggested?: boolean
          award_id?: string | null
          category?: Database["public"]["Enums"]["mvp_category"] | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          session_id?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          ai_suggested?: boolean
          award_id?: string | null
          category?: Database["public"]["Enums"]["mvp_category"] | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          session_id?: string | null
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mvp_audit_log_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      nearest_mosque_cache: {
        Row: {
          cache_key: string
          fetched_at: string
          found: boolean
          payload: NonNullable<Json>
          ttl_ms: number
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          fetched_at?: string
          found: boolean
          payload: NonNullable<Json>
          ttl_ms: number
        }
        Update: {
          cache_key?: string
          fetched_at?: string
          found?: boolean
          payload?: NonNullable<Json>
          ttl_ms?: number
        }
        Relationships: []
      }
      notification_campaigns: {
        Row: {
          audience: NonNullable<Json>
          body: string | null
          campaign_type: string
          category: string
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          id: string
          link: string | null
          priority: number
          promo_code: string | null
          recipient_count: number
          scheduled_for: string | null
          sent_count: number
          skipped_count: number
          started_at: string | null
          status: Database["public"]["Enums"]["broadcast_status"]
          store_link: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: NonNullable<Json>
          body?: string | null
          campaign_type?: string
          category?: string
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          link?: string | null
          priority?: number
          promo_code?: string | null
          recipient_count?: number
          scheduled_for?: string | null
          sent_count?: number
          skipped_count?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["broadcast_status"]
          store_link?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          audience?: NonNullable<Json>
          body?: string | null
          campaign_type?: string
          category?: string
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          link?: string | null
          priority?: number
          promo_code?: string | null
          recipient_count?: number
          scheduled_for?: string | null
          sent_count?: number
          skipped_count?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["broadcast_status"]
          store_link?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_deliveries: {
        Row: {
          campaign_id: string | null
          category: Database["public"]["Enums"]["notification_category"]
          dedup_key: string | null
          id: string
          metadata: NonNullable<Json>
          notification_id: string | null
          opened_at: string | null
          priority: number
          sent_at: string
          skipped_reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          category: Database["public"]["Enums"]["notification_category"]
          dedup_key?: string | null
          id?: string
          metadata?: NonNullable<Json>
          notification_id?: string | null
          opened_at?: string | null
          priority?: number
          sent_at?: string
          skipped_reason?: string | null
          user_id: string
        }
        Update: {
          campaign_id?: string | null
          category?: Database["public"]["Enums"]["notification_category"]
          dedup_key?: string | null
          id?: string
          metadata?: NonNullable<Json>
          notification_id?: string | null
          opened_at?: string | null
          priority?: number
          sent_at?: string
          skipped_reason?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_history: {
        Row: {
          body: string
          campaign_id: string | null
          category: string | null
          clicked_at: string | null
          created_at: string
          dedupe_key: string | null
          delivered_at: string | null
          icon_url: string | null
          id: string
          image_url: string | null
          opened_at: string | null
          status: string
          title: string
          url: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          campaign_id?: string | null
          category?: string | null
          clicked_at?: string | null
          created_at?: string
          dedupe_key?: string | null
          delivered_at?: string | null
          icon_url?: string | null
          id?: string
          image_url?: string | null
          opened_at?: string | null
          status?: string
          title: string
          url?: string | null
          user_id: string
        }
        Update: {
          body?: string
          campaign_id?: string | null
          category?: string | null
          clicked_at?: string | null
          created_at?: string
          dedupe_key?: string | null
          delivered_at?: string | null
          icon_url?: string | null
          id?: string
          image_url?: string | null
          opened_at?: string | null
          status?: string
          title?: string
          url?: string | null
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          link: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      omni_growth_event_deliveries: {
        Row: {
          aggregate_id: string
          aggregate_kind: string
          aggregate_revision: number
          attempts: number
          available_at: string
          created_at: string
          event_id: string
          event_type: string
          finished_at: string | null
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          receipt: Json | null
          state: string
          transaction_identity: string
        }
        ComputedFields: never
        Insert: {
          aggregate_id: string
          aggregate_kind: string
          aggregate_revision: number
          attempts?: number
          available_at?: string
          created_at?: string
          event_id: string
          event_type: string
          finished_at?: string | null
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          receipt?: Json | null
          state?: string
          transaction_identity: string
        }
        Update: {
          aggregate_id?: string
          aggregate_kind?: string
          aggregate_revision?: number
          attempts?: number
          available_at?: string
          created_at?: string
          event_id?: string
          event_type?: string
          finished_at?: string | null
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          receipt?: Json | null
          state?: string
          transaction_identity?: string
        }
        Relationships: []
      }
      omni_marketing_email_approvals: {
        Row: {
          accepted: number
          actor_id: string
          ambiguous: number
          approval_fingerprint: string
          approval_nonce: string
          approved_at: string
          approved_count: number | null
          approved_payload: NonNullable<Json>
          approved_users: string[]
          campaign_id: string
          cursor_pos: number
          failed: number
          lease_token: string | null
          lease_until: string | null
          recipient_user_id: string | null
          scheduled_for: string
          send_started_at: string | null
          skipped: number
        }
        ComputedFields: never
        Insert: {
          accepted?: number
          actor_id: string
          ambiguous?: number
          approval_fingerprint: string
          approval_nonce: string
          approved_at?: string
          approved_count?: never
          approved_payload: NonNullable<Json>
          approved_users: string[]
          campaign_id: string
          cursor_pos?: number
          failed?: number
          lease_token?: string | null
          lease_until?: string | null
          recipient_user_id?: string | null
          scheduled_for: string
          send_started_at?: string | null
          skipped?: number
        }
        Update: {
          accepted?: number
          actor_id?: string
          ambiguous?: number
          approval_fingerprint?: string
          approval_nonce?: string
          approved_at?: string
          approved_count?: never
          approved_payload?: NonNullable<Json>
          approved_users?: string[]
          campaign_id?: string
          cursor_pos?: number
          failed?: number
          lease_token?: string | null
          lease_until?: string | null
          recipient_user_id?: string | null
          scheduled_for?: string
          send_started_at?: string | null
          skipped?: number
        }
        Relationships: [
          {
            foreignKeyName: "omni_marketing_email_approvals_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "notification_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      omni_marketing_email_policy: {
        Row: {
          enabled: boolean
          id: boolean
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
        }
        Update: {
          enabled?: boolean
          id?: boolean
        }
        Relationships: []
      }
      omni_wishlist_alert_policy: {
        Row: {
          enabled: boolean
          id: boolean
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
        }
        Update: {
          enabled?: boolean
          id?: boolean
        }
        Relationships: []
      }
      omni_workflow_budget: {
        Row: {
          actor: string | null
          daily_attempt_limit: number
          max_per_tick: number
          singleton: boolean
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          daily_attempt_limit?: number
          max_per_tick?: number
          singleton?: boolean
          updated_at?: string
          version?: number
        }
        Update: {
          actor?: string | null
          daily_attempt_limit?: number
          max_per_tick?: number
          singleton?: boolean
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      omni_workflow_commands: {
        Row: {
          actor: string
          body: NonNullable<Json>
          created_at: string
          operation: string
          receipt: NonNullable<Json>
          request_id: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          body: NonNullable<Json>
          created_at?: string
          operation: string
          receipt: NonNullable<Json>
          request_id: string
        }
        Update: {
          actor?: string
          body?: NonNullable<Json>
          created_at?: string
          operation?: string
          receipt?: NonNullable<Json>
          request_id?: string
        }
        Relationships: []
      }
      omni_workflow_day_usage: {
        Row: {
          attempts: number
          run_day: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          run_day: string
        }
        Update: {
          attempts?: number
          run_day?: string
        }
        Relationships: []
      }
      omni_workflow_runs: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          actions: NonNullable<Json>
          attempt_history: NonNullable<Json>
          attempts: number
          condition_kind: string
          created_at: string
          event_key: string
          failed_action: string | null
          finished_at: string | null
          id: string
          last_error: string | null
          next_attempt_at: string
          product_id: string | null
          retry_of: string | null
          source_event_key: string | null
          state: string
          steps: NonNullable<Json>
          test_mode: boolean
          workflow_id: string
          workflow_version: number
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          actions: NonNullable<Json>
          attempt_history?: NonNullable<Json>
          attempts?: number
          condition_kind: string
          created_at?: string
          event_key: string
          failed_action?: string | null
          finished_at?: string | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          product_id?: string | null
          retry_of?: string | null
          source_event_key?: string | null
          state?: string
          steps?: NonNullable<Json>
          test_mode?: boolean
          workflow_id: string
          workflow_version: number
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          actions?: NonNullable<Json>
          attempt_history?: NonNullable<Json>
          attempts?: number
          condition_kind?: string
          created_at?: string
          event_key?: string
          failed_action?: string | null
          finished_at?: string | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          product_id?: string | null
          retry_of?: string | null
          source_event_key?: string | null
          state?: string
          steps?: NonNullable<Json>
          test_mode?: boolean
          workflow_id?: string
          workflow_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "omni_workflow_runs_retry_of_fkey"
            columns: ["retry_of"]
            isOneToOne: true
            referencedRelation: "omni_workflow_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "omni_workflow_runs_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "omni_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      omni_workflows: {
        Row: {
          actions: NonNullable<Json>
          active_since: string | null
          actor: string
          condition_kind: string
          dispatch_checked_at: string | null
          id: string
          name: string
          state: string
          trigger_kind: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          actions: NonNullable<Json>
          active_since?: string | null
          actor: string
          condition_kind: string
          dispatch_checked_at?: string | null
          id?: string
          name: string
          state?: string
          trigger_kind: string
          updated_at?: string
          version?: number
        }
        Update: {
          actions?: NonNullable<Json>
          active_since?: string | null
          actor?: string
          condition_kind?: string
          dispatch_checked_at?: string | null
          id?: string
          name?: string
          state?: string
          trigger_kind?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      order_entitlements: {
        Row: {
          amount_cents: number
          competition_league_id: string | null
          competition_season_id: string | null
          created_at: string
          currency: string
          discount_pct: number
          discount_source_tier: string | null
          division_code: string | null
          fulfilled_at: string | null
          id: string
          kind: string
          order_id: string
          state: string
          target_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          competition_league_id?: string | null
          competition_season_id?: string | null
          created_at?: string
          currency: string
          discount_pct?: number
          discount_source_tier?: string | null
          division_code?: string | null
          fulfilled_at?: string | null
          id?: string
          kind: string
          order_id: string
          state?: string
          target_id: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          competition_league_id?: string | null
          competition_season_id?: string | null
          created_at?: string
          currency?: string
          discount_pct?: number
          discount_source_tier?: string | null
          division_code?: string | null
          fulfilled_at?: string | null
          id?: string
          kind?: string
          order_id?: string
          state?: string
          target_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_entitlements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_entitlements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_entitlements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          blank_inspected_at: string | null
          blank_inspected_by: string | null
          customer_input_snapshot: Json | null
          id: string
          line_key: string
          manufacturing_tracked: boolean
          order_id: string
          package_snapshot: Json | null
          printing_started_at: string | null
          printing_started_by: string | null
          product_title: string
          quantity: number
          restock_disposition: string | null
          unit_price_cents: number
          variant_id: string
          variant_label: string | null
        }
        ComputedFields: never
        Insert: {
          blank_inspected_at?: string | null
          blank_inspected_by?: string | null
          customer_input_snapshot?: Json | null
          id?: string
          line_key?: string
          manufacturing_tracked?: boolean
          order_id: string
          package_snapshot?: Json | null
          printing_started_at?: string | null
          printing_started_by?: string | null
          product_title: string
          quantity: number
          restock_disposition?: string | null
          unit_price_cents: number
          variant_id: string
          variant_label?: string | null
        }
        Update: {
          blank_inspected_at?: string | null
          blank_inspected_by?: string | null
          customer_input_snapshot?: Json | null
          id?: string
          line_key?: string
          manufacturing_tracked?: boolean
          order_id?: string
          package_snapshot?: Json | null
          printing_started_at?: string | null
          printing_started_by?: string | null
          product_title?: string
          quantity?: number
          restock_disposition?: string | null
          unit_price_cents?: number
          variant_id?: string
          variant_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_notes: {
        Row: {
          author_id: string
          author_name: string
          body: string
          created_at: string
          id: string
          is_internal: boolean
          order_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name?: string
          body: string
          created_at?: string
          id?: string
          is_internal?: boolean
          order_id: string
        }
        Update: {
          author_id?: string
          author_name?: string
          body?: string
          created_at?: string
          id?: string
          is_internal?: boolean
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "order_notes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_notes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_notes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          attribution: Json | null
          barakah_contribution_cents: number
          base_currency: string
          bundle_discount_cents: number
          carrier: string | null
          commerce_quote: Json | null
          commission_cents: number | null
          commission_rate_bps_snapshot: number | null
          created_at: string
          currency: string
          delivered_at: string | null
          discount_code_id: string | null
          discount_released: boolean
          fx_rate_snapshot: Json | null
          guest_email: string | null
          guest_expires_at: string | null
          guest_token: string | null
          gwp_offer_id: string | null
          id: string
          member_discount_cents: number
          member_discount_pct: number
          member_shipping_discount_cents: number
          member_tier_snapshot: string | null
          net_to_organizer_cents: number | null
          notes: string | null
          organizer_user_id: string | null
          packed_at: string | null
          paid_at: string | null
          payment_method: string | null
          payment_mode: string | null
          production_locked_at: string | null
          production_locked_by: string | null
          refund_of_order_id: string | null
          reservation_expires_at: string | null
          reservation_released: boolean
          reward_amount_cents: number
          reward_code: string | null
          reward_free_shipping: boolean
          reward_percent: number | null
          reward_shipping_discount_cents: number
          shipped_at: string | null
          shipping_address: string | null
          shipping_cents: number
          shipping_city: string | null
          shipping_country: string | null
          shipping_name: string | null
          shipping_phone: string | null
          shipping_postcode: string | null
          shipping_rate_id: string | null
          signup_discount_cents: number
          signup_discount_pct: number | null
          status: Database["public"]["Enums"]["order_status"]
          stock_restored: boolean
          store_slug: string
          subtotal_cents: number
          total_cents: number
          tracking_number: string | null
          tracking_url: string | null
          updated_at: string
          user_id: string | null
          volume_discount_cents: number
        }
        ComputedFields: never
        Insert: {
          attribution?: Json | null
          barakah_contribution_cents?: number
          base_currency?: string
          bundle_discount_cents?: number
          carrier?: string | null
          commerce_quote?: Json | null
          commission_cents?: number | null
          commission_rate_bps_snapshot?: number | null
          created_at?: string
          currency?: string
          delivered_at?: string | null
          discount_code_id?: string | null
          discount_released?: boolean
          fx_rate_snapshot?: Json | null
          guest_email?: string | null
          guest_expires_at?: string | null
          guest_token?: string | null
          gwp_offer_id?: string | null
          id?: string
          member_discount_cents?: number
          member_discount_pct?: number
          member_shipping_discount_cents?: number
          member_tier_snapshot?: string | null
          net_to_organizer_cents?: number | null
          notes?: string | null
          organizer_user_id?: string | null
          packed_at?: string | null
          paid_at?: string | null
          payment_method?: string | null
          payment_mode?: string | null
          production_locked_at?: string | null
          production_locked_by?: string | null
          refund_of_order_id?: string | null
          reservation_expires_at?: string | null
          reservation_released?: boolean
          reward_amount_cents?: number
          reward_code?: string | null
          reward_free_shipping?: boolean
          reward_percent?: number | null
          reward_shipping_discount_cents?: number
          shipped_at?: string | null
          shipping_address?: string | null
          shipping_cents?: number
          shipping_city?: string | null
          shipping_country?: string | null
          shipping_name?: string | null
          shipping_phone?: string | null
          shipping_postcode?: string | null
          shipping_rate_id?: string | null
          signup_discount_cents?: number
          signup_discount_pct?: number | null
          status?: Database["public"]["Enums"]["order_status"]
          stock_restored?: boolean
          store_slug?: string
          subtotal_cents?: number
          total_cents?: number
          tracking_number?: string | null
          tracking_url?: string | null
          updated_at?: string
          user_id?: string | null
          volume_discount_cents?: number
        }
        Update: {
          attribution?: Json | null
          barakah_contribution_cents?: number
          base_currency?: string
          bundle_discount_cents?: number
          carrier?: string | null
          commerce_quote?: Json | null
          commission_cents?: number | null
          commission_rate_bps_snapshot?: number | null
          created_at?: string
          currency?: string
          delivered_at?: string | null
          discount_code_id?: string | null
          discount_released?: boolean
          fx_rate_snapshot?: Json | null
          guest_email?: string | null
          guest_expires_at?: string | null
          guest_token?: string | null
          gwp_offer_id?: string | null
          id?: string
          member_discount_cents?: number
          member_discount_pct?: number
          member_shipping_discount_cents?: number
          member_tier_snapshot?: string | null
          net_to_organizer_cents?: number | null
          notes?: string | null
          organizer_user_id?: string | null
          packed_at?: string | null
          paid_at?: string | null
          payment_method?: string | null
          payment_mode?: string | null
          production_locked_at?: string | null
          production_locked_by?: string | null
          refund_of_order_id?: string | null
          reservation_expires_at?: string | null
          reservation_released?: boolean
          reward_amount_cents?: number
          reward_code?: string | null
          reward_free_shipping?: boolean
          reward_percent?: number | null
          reward_shipping_discount_cents?: number
          shipped_at?: string | null
          shipping_address?: string | null
          shipping_cents?: number
          shipping_city?: string | null
          shipping_country?: string | null
          shipping_name?: string | null
          shipping_phone?: string | null
          shipping_postcode?: string | null
          shipping_rate_id?: string | null
          signup_discount_cents?: number
          signup_discount_pct?: number | null
          status?: Database["public"]["Enums"]["order_status"]
          stock_restored?: boolean
          store_slug?: string
          subtotal_cents?: number
          total_cents?: number
          tracking_number?: string | null
          tracking_url?: string | null
          updated_at?: string
          user_id?: string | null
          volume_discount_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "orders_gwp_offer_id_fkey"
            columns: ["gwp_offer_id"]
            isOneToOne: false
            referencedRelation: "store_gwp_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_refund_of_order_id_fkey"
            columns: ["refund_of_order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_refund_of_order_id_fkey"
            columns: ["refund_of_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_refund_of_order_id_fkey"
            columns: ["refund_of_order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      organizer_applications: {
        Row: {
          city: string
          created_at: string
          decided_at: string | null
          id: string
          ig_handle: string | null
          pitch_text: string
          reviewer_id: string | null
          reviewer_note: string | null
          sport: string
          status: Database["public"]["Enums"]["organizer_application_status"]
          support_thread_id: string | null
          user_id: string
          venues_text: string
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          city: string
          created_at?: string
          decided_at?: string | null
          id?: string
          ig_handle?: string | null
          pitch_text: string
          reviewer_id?: string | null
          reviewer_note?: string | null
          sport: string
          status?: Database["public"]["Enums"]["organizer_application_status"]
          support_thread_id?: string | null
          user_id: string
          venues_text: string
          whatsapp: string
        }
        Update: {
          city?: string
          created_at?: string
          decided_at?: string | null
          id?: string
          ig_handle?: string | null
          pitch_text?: string
          reviewer_id?: string | null
          reviewer_note?: string | null
          sport?: string
          status?: Database["public"]["Enums"]["organizer_application_status"]
          support_thread_id?: string | null
          user_id?: string
          venues_text?: string
          whatsapp?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizer_applications_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "organizer_applications_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizer_applications_support_thread_id_fkey"
            columns: ["support_thread_id"]
            isOneToOne: false
            referencedRelation: "dm_threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizer_applications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "organizer_applications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organizer_payouts: {
        Row: {
          commission_cents: number
          created_at: string
          failed_reason: string | null
          gross_cents: number
          hitpay_payout_id: string | null
          id: string
          net_cents: number
          note: string | null
          order_count: number
          organizer_user_id: string
          paid_at: string | null
          paid_by: string | null
          period_end: string
          period_start: string
          status: Database["public"]["Enums"]["organizer_payout_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission_cents?: number
          created_at?: string
          failed_reason?: string | null
          gross_cents?: number
          hitpay_payout_id?: string | null
          id?: string
          net_cents?: number
          note?: string | null
          order_count?: number
          organizer_user_id: string
          paid_at?: string | null
          paid_by?: string | null
          period_end: string
          period_start: string
          status?: Database["public"]["Enums"]["organizer_payout_status"]
          updated_at?: string
        }
        Update: {
          commission_cents?: number
          created_at?: string
          failed_reason?: string | null
          gross_cents?: number
          hitpay_payout_id?: string | null
          id?: string
          net_cents?: number
          note?: string | null
          order_count?: number
          organizer_user_id?: string
          paid_at?: string | null
          paid_by?: string | null
          period_end?: string
          period_start?: string
          status?: Database["public"]["Enums"]["organizer_payout_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizer_payouts_organizer_user_id_fkey"
            columns: ["organizer_user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "organizer_payouts_organizer_user_id_fkey"
            columns: ["organizer_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizer_payouts_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "organizer_payouts_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_payments: {
        Row: {
          amount_cents: number | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          id: string
          manual_review_status: string
          manual_reviewed_at: string | null
          manual_reviewed_by: string | null
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          receipt_analyzed_at: string | null
          receipt_flags: Json | null
          receipt_hash: string | null
          receipt_ocr: Json | null
          receipt_ocr_error: string | null
          receipt_ocr_started_at: string | null
          receipt_ocr_status: string
          receipt_path: string | null
          receipt_url: string | null
          reference_id: string | null
          refund_amount_cents: number | null
          refund_reason: string | null
          refunded_at: string | null
          rejection_reason: string | null
          session_id: string
          status: Database["public"]["Enums"]["payment_review_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          manual_review_status?: string
          manual_reviewed_at?: string | null
          manual_reviewed_by?: string | null
          method: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          receipt_analyzed_at?: string | null
          receipt_flags?: Json | null
          receipt_hash?: string | null
          receipt_ocr?: Json | null
          receipt_ocr_error?: string | null
          receipt_ocr_started_at?: string | null
          receipt_ocr_status?: string
          receipt_path?: string | null
          receipt_url?: string | null
          reference_id?: string | null
          refund_amount_cents?: number | null
          refund_reason?: string | null
          refunded_at?: string | null
          rejection_reason?: string | null
          session_id: string
          status?: Database["public"]["Enums"]["payment_review_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          manual_review_status?: string
          manual_reviewed_at?: string | null
          manual_reviewed_by?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          receipt_analyzed_at?: string | null
          receipt_flags?: Json | null
          receipt_hash?: string | null
          receipt_ocr?: Json | null
          receipt_ocr_error?: string | null
          receipt_ocr_started_at?: string | null
          receipt_ocr_status?: string
          receipt_path?: string | null
          receipt_url?: string | null
          reference_id?: string | null
          refund_amount_cents?: number | null
          refund_reason?: string | null
          refunded_at?: string | null
          rejection_reason?: string | null
          session_id?: string
          status?: Database["public"]["Enums"]["payment_review_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "participant_payments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_audit_logs: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          new_status: string | null
          payment_id: string
          previous_status: string | null
          reason: string | null
          session_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          new_status?: string | null
          payment_id: string
          previous_status?: string | null
          reason?: string | null
          session_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          new_status?: string | null
          payment_id?: string
          previous_status?: string | null
          reason?: string | null
          session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_audit_logs_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "participant_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_audit_logs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_authority_context_v2: {
        Row: {
          actor: string
          operation_key: string
          request: NonNullable<Json>
          scope: string
          target: string | null
          xid: number
        }
        ComputedFields: never
        Insert: {
          actor: string
          operation_key: string
          request: NonNullable<Json>
          scope: string
          target?: string | null
          xid: number
        }
        Update: {
          actor?: string
          operation_key?: string
          request?: NonNullable<Json>
          scope?: string
          target?: string | null
          xid?: number
        }
        Relationships: []
      }
      payment_authority_epoch_v2: {
        Row: {
          epoch: number
          id: number
        }
        ComputedFields: never
        Insert: {
          epoch: number
          id: number
        }
        Update: {
          epoch?: number
          id?: number
        }
        Relationships: []
      }
      payment_authority_receipts_v2: {
        Row: {
          actor: string
          operation_key: string
          request: NonNullable<Json>
          result: NonNullable<Json>
          scope: string
          target: string | null
        }
        ComputedFields: never
        Insert: {
          actor: string
          operation_key: string
          request: NonNullable<Json>
          result: NonNullable<Json>
          scope: string
          target?: string | null
        }
        Update: {
          actor?: string
          operation_key?: string
          request?: NonNullable<Json>
          result?: NonNullable<Json>
          scope?: string
          target?: string | null
        }
        Relationships: []
      }
      payment_fallback_evidence_v2: {
        Row: {
          evidence_sha256: string
          expires_at: string
          issued_at: string
          issuer: string
          mode: string
          revision: string
        }
        ComputedFields: never
        Insert: {
          evidence_sha256: string
          expires_at: string
          issued_at: string
          issuer: string
          mode: string
          revision: string
        }
        Update: {
          evidence_sha256?: string
          expires_at?: string
          issued_at?: string
          issuer?: string
          mode?: string
          revision?: string
        }
        Relationships: []
      }
      payment_message_reports: {
        Row: {
          created_at: string
          id: string
          message_id: string
          reason: string
          reporter_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message_id: string
          reason: string
          reporter_id: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          message_id?: string
          reason?: string
          reporter_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_message_reports_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "payment_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_messages: {
        Row: {
          body: string | null
          created_at: string
          hidden_at: string | null
          hidden_by: string | null
          hidden_reason: string | null
          id: string
          kind: Database["public"]["Enums"]["payment_message_kind"]
          media_url: string | null
          participant_id: string
          reply_to: string | null
          sender_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["payment_message_kind"]
          media_url?: string | null
          participant_id: string
          reply_to?: string | null
          sender_id: string
          session_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["payment_message_kind"]
          media_url?: string | null
          participant_id?: string
          reply_to?: string | null
          sender_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_refund_events: {
        Row: {
          action: string
          actor_id: string
          amount_cents: number | null
          created_at: string
          id: string
          note: string | null
          payment_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          amount_cents?: number | null
          created_at?: string
          id?: string
          note?: string | null
          payment_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          amount_cents?: number | null
          created_at?: string
          id?: string
          note?: string | null
          payment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_refund_events_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "participant_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_scan_analytics: {
        Row: {
          confidence: number | null
          created_at: string
          device_type: string | null
          error_code: string | null
          id: string
          image_source: string | null
          missing_fields: string[] | null
          os_family: string | null
          outcome: string
          payment_id: string | null
          scan_kind: string
          session_id: string | null
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          created_at?: string
          device_type?: string | null
          error_code?: string | null
          id?: string
          image_source?: string | null
          missing_fields?: string[] | null
          os_family?: string | null
          outcome: string
          payment_id?: string | null
          scan_kind: string
          session_id?: string | null
        }
        Update: {
          confidence?: number | null
          created_at?: string
          device_type?: string | null
          error_code?: string | null
          id?: string
          image_source?: string | null
          missing_fields?: string[] | null
          os_family?: string | null
          outcome?: string
          payment_id?: string | null
          scan_kind?: string
          session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_scan_analytics_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "participant_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_scan_analytics_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          order_id: string | null
          provider: Database["public"]["Enums"]["payment_provider"]
          provider_ref: string | null
          receipt_analyzed_at: string | null
          receipt_confidence: string | null
          receipt_ocr: Json | null
          receipt_status: string | null
          rejection_customer_note: string | null
          rejection_reason_code: string | null
          session_id: string | null
          status: Database["public"]["Enums"]["payment_status"]
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          id?: string
          order_id?: string | null
          provider: Database["public"]["Enums"]["payment_provider"]
          provider_ref?: string | null
          receipt_analyzed_at?: string | null
          receipt_confidence?: string | null
          receipt_ocr?: Json | null
          receipt_status?: string | null
          rejection_customer_note?: string | null
          rejection_reason_code?: string | null
          session_id?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          user_id?: string | null
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          order_id?: string | null
          provider?: Database["public"]["Enums"]["payment_provider"]
          provider_ref?: string | null
          receipt_analyzed_at?: string | null
          receipt_confidence?: string | null
          receipt_ocr?: Json | null
          receipt_status?: string | null
          rejection_customer_note?: string | null
          rejection_reason_code?: string | null
          session_id?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_motivation_cache: {
        Row: {
          expires_at: string
          level: number
          message: string
          reroll_count: number
          reroll_date: string
          source: string
          surface: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          level?: number
          message: string
          reroll_count?: number
          reroll_date?: string
          source?: string
          surface: string
          updated_at?: string
          user_id: string
        }
        Update: {
          expires_at?: string
          level?: number
          message?: string
          reroll_count?: number
          reroll_date?: string
          source?: string
          surface?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_motivation_cache_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      personal_motivation_errors: {
        Row: {
          at: string
          created_at: string
          id: string
          message: string | null
          method: string | null
          path: string | null
          reason: string
          request_id: string | null
          session_id: string | null
          surface: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          created_at?: string
          id?: string
          message?: string | null
          method?: string | null
          path?: string | null
          reason: string
          request_id?: string | null
          session_id?: string | null
          surface?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          at?: string
          created_at?: string
          id?: string
          message?: string | null
          method?: string | null
          path?: string | null
          reason?: string
          request_id?: string | null
          session_id?: string | null
          surface?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      plan_item_completions: {
        Row: {
          category: string
          completed_at: string
          id: string
          title: string
          user_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          category: string
          completed_at?: string
          id?: string
          title: string
          user_id: string
          week_start: string
        }
        Update: {
          category?: string
          completed_at?: string
          id?: string
          title?: string
          user_id?: string
          week_start?: string
        }
        Relationships: []
      }
      play_page_config: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      playbook_completion: {
        Row: {
          completed: boolean
          completed_at: string | null
          dismissed: boolean
          done_plays: NonNullable<Json>
          drops_celebrated: boolean
          last_marked: Json | null
          membership_key: string | null
          tier: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          completed_at?: string | null
          dismissed?: boolean
          done_plays?: NonNullable<Json>
          drops_celebrated?: boolean
          last_marked?: Json | null
          membership_key?: string | null
          tier?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          completed?: boolean
          completed_at?: string | null
          dismissed?: boolean
          done_plays?: NonNullable<Json>
          drops_celebrated?: boolean
          last_marked?: Json | null
          membership_key?: string | null
          tier?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "playbook_completion_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "playbook_completion_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_shares: {
        Row: {
          caption: string | null
          caption_source: string | null
          channel: string
          created_at: string
          id: string
          mood: string
          session_id: string
          sharer_user_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          caption_source?: string | null
          channel: string
          created_at?: string
          id?: string
          mood: string
          session_id: string
          sharer_user_id: string
          token: string
        }
        Update: {
          caption?: string | null
          caption_source?: string | null
          channel?: string
          created_at?: string
          id?: string
          mood?: string
          session_id?: string
          sharer_user_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_shares_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      prayer_logs: {
        Row: {
          id: string
          prayed_at: string
          prayer: Database["public"]["Enums"]["prayer_name"]
          prayer_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          prayed_at?: string
          prayer: Database["public"]["Enums"]["prayer_name"]
          prayer_date: string
          user_id: string
        }
        Update: {
          id?: string
          prayed_at?: string
          prayer?: Database["public"]["Enums"]["prayer_name"]
          prayer_date?: string
          user_id?: string
        }
        Relationships: []
      }
      preview_cart_items: {
        Row: {
          cart_id: string
          created_at: string
          customer_input_snapshot: Json | null
          id: string
          line_key: string
          quantity: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          cart_id: string
          created_at?: string
          customer_input_snapshot?: Json | null
          id?: string
          line_key?: string
          quantity?: number
          variant_id: string
        }
        Update: {
          cart_id?: string
          created_at?: string
          customer_input_snapshot?: Json | null
          id?: string
          line_key?: string
          quantity?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "preview_cart_items_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "preview_carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preview_cart_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preview_cart_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      preview_carts: {
        Row: {
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      preview_order_items: {
        Row: {
          customer_input_snapshot: Json | null
          id: string
          line_key: string
          order_id: string
          product_title: string
          quantity: number
          unit_price_cents: number
          variant_id: string
          variant_label: string | null
        }
        ComputedFields: never
        Insert: {
          customer_input_snapshot?: Json | null
          id?: string
          line_key?: string
          order_id: string
          product_title: string
          quantity?: number
          unit_price_cents: number
          variant_id: string
          variant_label?: string | null
        }
        Update: {
          customer_input_snapshot?: Json | null
          id?: string
          line_key?: string
          order_id?: string
          product_title?: string
          quantity?: number
          unit_price_cents?: number
          variant_id?: string
          variant_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "preview_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "preview_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      preview_orders: {
        Row: {
          commerce_quote: Json | null
          created_at: string
          currency: string
          discount_cents: number
          id: string
          notes: string | null
          payment_method: string | null
          payment_outcome: string | null
          shipping_address: string | null
          shipping_cents: number
          shipping_city: string | null
          shipping_country: string | null
          shipping_name: string | null
          shipping_phone: string | null
          shipping_postcode: string | null
          status: string
          subtotal_cents: number
          total_cents: number
          updated_at: string
          user_id: string
          xp_redeemed: number
        }
        ComputedFields: never
        Insert: {
          commerce_quote?: Json | null
          created_at?: string
          currency?: string
          discount_cents?: number
          id?: string
          notes?: string | null
          payment_method?: string | null
          payment_outcome?: string | null
          shipping_address?: string | null
          shipping_cents?: number
          shipping_city?: string | null
          shipping_country?: string | null
          shipping_name?: string | null
          shipping_phone?: string | null
          shipping_postcode?: string | null
          status?: string
          subtotal_cents?: number
          total_cents?: number
          updated_at?: string
          user_id: string
          xp_redeemed?: number
        }
        Update: {
          commerce_quote?: Json | null
          created_at?: string
          currency?: string
          discount_cents?: number
          id?: string
          notes?: string | null
          payment_method?: string | null
          payment_outcome?: string | null
          shipping_address?: string | null
          shipping_cents?: number
          shipping_city?: string | null
          shipping_country?: string | null
          shipping_name?: string | null
          shipping_phone?: string | null
          shipping_postcode?: string | null
          status?: string
          subtotal_cents?: number
          total_cents?: number
          updated_at?: string
          user_id?: string
          xp_redeemed?: number
        }
        Relationships: []
      }
      product_ai_drafts: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          product_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          product_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          product_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "product_ai_drafts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "product_ai_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ai_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ai_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_bundles: {
        Row: {
          active: boolean
          created_at: string
          discount_pct: number
          id: string
          name: string
          product_ids: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          discount_pct?: number
          id?: string
          name: string
          product_ids?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          discount_pct?: number
          id?: string
          name?: string
          product_ids?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      product_digital_assets: {
        Row: {
          bytes: number | null
          created_at: string
          created_by: string | null
          filename: string
          id: string
          is_current: boolean
          mime: string | null
          product_id: string
          storage_path: string
          version: number
        }
        ComputedFields: never
        Insert: {
          bytes?: number | null
          created_at?: string
          created_by?: string | null
          filename: string
          id?: string
          is_current?: boolean
          mime?: string | null
          product_id: string
          storage_path: string
          version?: number
        }
        Update: {
          bytes?: number | null
          created_at?: string
          created_by?: string | null
          filename?: string
          id?: string
          is_current?: boolean
          mime?: string | null
          product_id?: string
          storage_path?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_digital_assets_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_digital_assets_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_digital_assets_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_download_events: {
        Row: {
          allowed: boolean
          created_at: string
          entitlement_id: string
          id: string
          reason: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          allowed: boolean
          created_at?: string
          entitlement_id: string
          id?: string
          reason?: string | null
          user_id?: string | null
        }
        Update: {
          allowed?: boolean
          created_at?: string
          entitlement_id?: string
          id?: string
          reason?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_download_events_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "product_entitlements"
            referencedColumns: ["id"]
          },
        ]
      }
      product_entitlements: {
        Row: {
          created_at: string
          downloads_used: number
          email_hash: string | null
          free_claim_id: string | null
          id: string
          order_id: string | null
          order_item_id: string | null
          product_id: string
          revoked_reason: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          downloads_used?: number
          email_hash?: string | null
          free_claim_id?: string | null
          id?: string
          order_id?: string | null
          order_item_id?: string | null
          product_id: string
          revoked_reason?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          downloads_used?: number
          email_hash?: string | null
          free_claim_id?: string | null
          id?: string
          order_id?: string | null
          order_item_id?: string | null
          product_id?: string
          revoked_reason?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_entitlements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_entitlements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_entitlements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_entitlements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_entitlements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_entitlements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt: string | null
          id: string
          position: number
          product_id: string
          url: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          alt?: string | null
          id?: string
          position?: number
          product_id: string
          url: string
          version_id?: string | null
        }
        Update: {
          alt?: string | null
          id?: string
          position?: number
          product_id?: string
          url?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_license_codes: {
        Row: {
          assigned_at: string | null
          code_ciphertext: string
          code_hash: string
          created_at: string
          created_by: string | null
          entitlement_id: string | null
          id: string
          product_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          code_ciphertext: string
          code_hash: string
          created_at?: string
          created_by?: string | null
          entitlement_id?: string | null
          id?: string
          product_id: string
          status?: string
        }
        Update: {
          assigned_at?: string | null
          code_ciphertext?: string
          code_hash?: string
          created_at?: string
          created_by?: string | null
          entitlement_id?: string | null
          id?: string
          product_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_license_codes_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "product_entitlements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_license_codes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_license_codes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_license_codes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_packages: {
        Row: {
          campaign_eligible: boolean
          code: string
          id: string
          image_id: string | null
          included_items: NonNullable<Json>
          price_cents: number
          product_id: string
          sort: number
          title: string
        }
        ComputedFields: never
        Insert: {
          campaign_eligible?: boolean
          code: string
          id?: string
          image_id?: string | null
          included_items?: NonNullable<Json>
          price_cents: number
          product_id: string
          sort?: number
          title: string
        }
        Update: {
          campaign_eligible?: boolean
          code?: string
          id?: string
          image_id?: string | null
          included_items?: NonNullable<Json>
          price_cents?: number
          product_id?: string
          sort?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_packages_image_id_fkey"
            columns: ["image_id"]
            isOneToOne: false
            referencedRelation: "product_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_packages_image_id_fkey"
            columns: ["image_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_packages_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_packages_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_packages_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_seo_drafts: {
        Row: {
          faq: Json | null
          pillars: Json | null
          product_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          faq?: Json | null
          pillars?: Json | null
          product_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          faq?: Json | null
          pillars?: Json | null
          product_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_seo_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_seo_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_seo_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_seo_drafts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      product_variants: {
        Row: {
          color: string | null
          gtin: string | null
          height_cm: number | null
          id: string
          image_id: string | null
          length_cm: number | null
          mpn: string | null
          package_id: string | null
          price_cents: number | null
          product_id: string
          reserved: number
          size: string | null
          sku: string | null
          sort: number
          stock: number
          weight_g: number | null
          width_cm: number | null
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          gtin?: string | null
          height_cm?: number | null
          id?: string
          image_id?: string | null
          length_cm?: number | null
          mpn?: string | null
          package_id?: string | null
          price_cents?: number | null
          product_id: string
          reserved?: number
          size?: string | null
          sku?: string | null
          sort?: number
          stock?: number
          weight_g?: number | null
          width_cm?: number | null
        }
        Update: {
          color?: string | null
          gtin?: string | null
          height_cm?: number | null
          id?: string
          image_id?: string | null
          length_cm?: number | null
          mpn?: string | null
          package_id?: string | null
          price_cents?: number | null
          product_id?: string
          reserved?: number
          size?: string | null
          sku?: string | null
          sort?: number
          stock?: number
          weight_g?: number | null
          width_cm?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_image_id_fkey"
            columns: ["image_id"]
            isOneToOne: false
            referencedRelation: "product_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_image_id_fkey"
            columns: ["image_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "product_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_xp_rules: {
        Row: {
          exclusive: boolean
          product_id: string
          redeem_cost: number
          redeem_discount_cents: number
          unlock_threshold: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          exclusive?: boolean
          product_id: string
          redeem_cost?: number
          redeem_discount_cents?: number
          unlock_threshold?: number
          updated_at?: string
        }
        Update: {
          exclusive?: boolean
          product_id?: string
          redeem_cost?: number
          redeem_discount_cents?: number
          unlock_threshold?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_xp_rules_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_xp_rules_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_xp_rules_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          archived_at: string | null
          billing_model: string | null
          catalog_visible: boolean
          club_id: string | null
          collection_id: string | null
          compare_at_price_cents: number | null
          created_at: string
          currency: string
          customer_input_schema: Json | null
          delivery_method: string | null
          description: string | null
          download_limit: number
          draft_of: string | null
          drop_at: string | null
          early_access_until: string | null
          external_url: string | null
          faq: Json | null
          free_claim_limit: number
          fulfillment_type: string | null
          height_cm: number | null
          id: string
          inventory_policy: string | null
          is_active: boolean
          length_cm: number | null
          metadata: NonNullable<Json>
          payment_policy: string | null
          payment_rails: NonNullable<Json>
          pillars: Json | null
          preorder: boolean
          price_cents: number
          primary_media: string
          product_kind: string
          publish_at: string | null
          requires_package: boolean
          slug: string
          sort: number
          spin_frames: Json | null
          status: Database["public"]["Enums"]["store_entity_status"]
          store_slug: string
          thumb_url: string | null
          title: string
          unlock_level: number | null
          updated_at: string
          upsell_product_id: string | null
          version_id: string | null
          video_aspect: number | null
          video_height: number | null
          video_poster_url: string | null
          video_url: string | null
          video_width: number | null
          weight_g: number | null
          width_cm: number | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          billing_model?: string | null
          catalog_visible?: boolean
          club_id?: string | null
          collection_id?: string | null
          compare_at_price_cents?: number | null
          created_at?: string
          currency?: string
          customer_input_schema?: Json | null
          delivery_method?: string | null
          description?: string | null
          download_limit?: number
          draft_of?: string | null
          drop_at?: string | null
          early_access_until?: string | null
          external_url?: string | null
          faq?: Json | null
          free_claim_limit?: number
          fulfillment_type?: string | null
          height_cm?: number | null
          id?: string
          inventory_policy?: string | null
          is_active?: boolean
          length_cm?: number | null
          metadata?: NonNullable<Json>
          payment_policy?: string | null
          payment_rails?: NonNullable<Json>
          pillars?: Json | null
          preorder?: boolean
          price_cents: number
          primary_media?: string
          product_kind?: string
          publish_at?: string | null
          requires_package?: boolean
          slug: string
          sort?: number
          spin_frames?: Json | null
          status?: Database["public"]["Enums"]["store_entity_status"]
          store_slug?: string
          thumb_url?: string | null
          title: string
          unlock_level?: number | null
          updated_at?: string
          upsell_product_id?: string | null
          version_id?: string | null
          video_aspect?: number | null
          video_height?: number | null
          video_poster_url?: string | null
          video_url?: string | null
          video_width?: number | null
          weight_g?: number | null
          width_cm?: number | null
        }
        Update: {
          archived_at?: string | null
          billing_model?: string | null
          catalog_visible?: boolean
          club_id?: string | null
          collection_id?: string | null
          compare_at_price_cents?: number | null
          created_at?: string
          currency?: string
          customer_input_schema?: Json | null
          delivery_method?: string | null
          description?: string | null
          download_limit?: number
          draft_of?: string | null
          drop_at?: string | null
          early_access_until?: string | null
          external_url?: string | null
          faq?: Json | null
          free_claim_limit?: number
          fulfillment_type?: string | null
          height_cm?: number | null
          id?: string
          inventory_policy?: string | null
          is_active?: boolean
          length_cm?: number | null
          metadata?: NonNullable<Json>
          payment_policy?: string | null
          payment_rails?: NonNullable<Json>
          pillars?: Json | null
          preorder?: boolean
          price_cents?: number
          primary_media?: string
          product_kind?: string
          publish_at?: string | null
          requires_package?: boolean
          slug?: string
          sort?: number
          spin_frames?: Json | null
          status?: Database["public"]["Enums"]["store_entity_status"]
          store_slug?: string
          thumb_url?: string | null
          title?: string
          unlock_level?: number | null
          updated_at?: string
          upsell_product_id?: string | null
          version_id?: string | null
          video_aspect?: number | null
          video_height?: number | null
          video_poster_url?: string | null
          video_url?: string | null
          video_width?: number | null
          weight_g?: number | null
          width_cm?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "products_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_collection_fk"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "store_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_draft_of_fkey"
            columns: ["draft_of"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_draft_of_fkey"
            columns: ["draft_of"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_draft_of_fkey"
            columns: ["draft_of"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_username_aliases: {
        Row: {
          alias_username: string
          reason: string
          retired_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alias_username: string
          reason?: string
          retired_at?: string
          user_id: string
        }
        Update: {
          alias_username?: string
          reason?: string
          retired_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_username_aliases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "profile_username_aliases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          ai_call_trial_session_id: string | null
          allow_ai_calls: boolean
          arena_pro_trial_session_id: string | null
          avatar_url: string | null
          bio: string | null
          bio_public: string | null
          can_organize: boolean
          city: string | null
          created_at: string
          display_name: string | null
          display_tier: string
          fit_pref: string | null
          gender: string | null
          id: string
          is_public: boolean
          is_verified: boolean
          jersey_size: string | null
          journey_dismissed_at: string | null
          onboarded: boolean
          onboarded_at: string | null
          organizer_approved_at: string | null
          payout_bank_account_encrypted: string | null
          payout_bank_account_last4: string | null
          payout_bank_name: string | null
          payout_bank_verified_at: string | null
          payout_holder_name: string | null
          phone: string | null
          phone_verified_at: string | null
          updated_at: string
          username: string | null
          verification_celebrated_at: string | null
          verified_at: string | null
          verified_by: string | null
          verified_trigger: string | null
        }
        ComputedFields: never
        Insert: {
          ai_call_trial_session_id?: string | null
          allow_ai_calls?: boolean
          arena_pro_trial_session_id?: string | null
          avatar_url?: string | null
          bio?: string | null
          bio_public?: string | null
          can_organize?: boolean
          city?: string | null
          created_at?: string
          display_name?: string | null
          display_tier?: string
          fit_pref?: string | null
          gender?: string | null
          id: string
          is_public?: boolean
          is_verified?: boolean
          jersey_size?: string | null
          journey_dismissed_at?: string | null
          onboarded?: boolean
          onboarded_at?: string | null
          organizer_approved_at?: string | null
          payout_bank_account_encrypted?: string | null
          payout_bank_account_last4?: string | null
          payout_bank_name?: string | null
          payout_bank_verified_at?: string | null
          payout_holder_name?: string | null
          phone?: string | null
          phone_verified_at?: string | null
          updated_at?: string
          username?: string | null
          verification_celebrated_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
          verified_trigger?: string | null
        }
        Update: {
          ai_call_trial_session_id?: string | null
          allow_ai_calls?: boolean
          arena_pro_trial_session_id?: string | null
          avatar_url?: string | null
          bio?: string | null
          bio_public?: string | null
          can_organize?: boolean
          city?: string | null
          created_at?: string
          display_name?: string | null
          display_tier?: string
          fit_pref?: string | null
          gender?: string | null
          id?: string
          is_public?: boolean
          is_verified?: boolean
          jersey_size?: string | null
          journey_dismissed_at?: string | null
          onboarded?: boolean
          onboarded_at?: string | null
          organizer_approved_at?: string | null
          payout_bank_account_encrypted?: string | null
          payout_bank_account_last4?: string | null
          payout_bank_name?: string | null
          payout_bank_verified_at?: string | null
          payout_holder_name?: string | null
          phone?: string | null
          phone_verified_at?: string | null
          updated_at?: string
          username?: string | null
          verification_celebrated_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
          verified_trigger?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_id_auth_users_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "profiles_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "profiles_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles_private: {
        Row: {
          barakah_mode: boolean
          checkin_reminders_enabled: boolean
          coach_voice_uri: string | null
          deen_badges_public: boolean
          deletion_requested_at: string | null
          dominant_foot: string | null
          expiry_alert_channel: string
          expiry_alert_days: number
          friday_reminder: boolean
          glow_mode: boolean
          guidelines_accepted_at: string | null
          guidelines_version_accepted: string | null
          id: string
          inactivity_pause_days: number
          invite_permission: string
          jersey_size: string | null
          last_activity_at: string | null
          last_reminder_week: string | null
          legal_accepted_device: string | null
          legal_accepted_ip: string | null
          legal_accepted_language: string | null
          legal_accepted_region: string | null
          location: string | null
          location_source: string | null
          notif_achievements: boolean
          notif_clubs: boolean
          notif_deen: boolean
          notif_digest_mode: boolean
          notif_drops: boolean
          notif_engagement_score: number
          notif_host_updates: boolean
          notif_ignored_streak: number
          notif_mentions: boolean
          notif_messages: boolean
          notif_minimal_mode: boolean
          notif_nearby: boolean
          notif_orders: boolean
          notif_promos: boolean
          notif_promos_optin_at: string | null
          notif_promos_optout_at: string | null
          notif_quiet_end: string | null
          notif_quiet_start: string | null
          notif_referrals: boolean
          notif_reversal_failure_email: boolean
          notif_session_emails: boolean
          notif_sessions: boolean
          notif_silent_prayer: boolean
          notif_support_email: boolean
          online_status_visibility: string
          orders_waiting_seen_at: string | null
          phone: string | null
          prayer_reminders_enabled: boolean
          prayer_streak_optin: boolean
          preferred_city: string | null
          preferred_country: string | null
          preferred_currency: string | null
          privacy_accepted_at: string | null
          privacy_version_accepted: string | null
          ramadan_auto_detect: boolean
          recalibration_seen: boolean
          reminder_frequency: string
          reminder_personality: string
          reminder_time: string
          reminder_timezone: string
          reminders_enabled: boolean
          reputation_public: boolean
          reward_expiry_alerts_enabled: boolean
          session_visibility: string
          terms_accepted_at: string | null
          terms_version_accepted: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barakah_mode?: boolean
          checkin_reminders_enabled?: boolean
          coach_voice_uri?: string | null
          deen_badges_public?: boolean
          deletion_requested_at?: string | null
          dominant_foot?: string | null
          expiry_alert_channel?: string
          expiry_alert_days?: number
          friday_reminder?: boolean
          glow_mode?: boolean
          guidelines_accepted_at?: string | null
          guidelines_version_accepted?: string | null
          id: string
          inactivity_pause_days?: number
          invite_permission?: string
          jersey_size?: string | null
          last_activity_at?: string | null
          last_reminder_week?: string | null
          legal_accepted_device?: string | null
          legal_accepted_ip?: string | null
          legal_accepted_language?: string | null
          legal_accepted_region?: string | null
          location?: string | null
          location_source?: string | null
          notif_achievements?: boolean
          notif_clubs?: boolean
          notif_deen?: boolean
          notif_digest_mode?: boolean
          notif_drops?: boolean
          notif_engagement_score?: number
          notif_host_updates?: boolean
          notif_ignored_streak?: number
          notif_mentions?: boolean
          notif_messages?: boolean
          notif_minimal_mode?: boolean
          notif_nearby?: boolean
          notif_orders?: boolean
          notif_promos?: boolean
          notif_promos_optin_at?: string | null
          notif_promos_optout_at?: string | null
          notif_quiet_end?: string | null
          notif_quiet_start?: string | null
          notif_referrals?: boolean
          notif_reversal_failure_email?: boolean
          notif_session_emails?: boolean
          notif_sessions?: boolean
          notif_silent_prayer?: boolean
          notif_support_email?: boolean
          online_status_visibility?: string
          orders_waiting_seen_at?: string | null
          phone?: string | null
          prayer_reminders_enabled?: boolean
          prayer_streak_optin?: boolean
          preferred_city?: string | null
          preferred_country?: string | null
          preferred_currency?: string | null
          privacy_accepted_at?: string | null
          privacy_version_accepted?: string | null
          ramadan_auto_detect?: boolean
          recalibration_seen?: boolean
          reminder_frequency?: string
          reminder_personality?: string
          reminder_time?: string
          reminder_timezone?: string
          reminders_enabled?: boolean
          reputation_public?: boolean
          reward_expiry_alerts_enabled?: boolean
          session_visibility?: string
          terms_accepted_at?: string | null
          terms_version_accepted?: string | null
          updated_at?: string
        }
        Update: {
          barakah_mode?: boolean
          checkin_reminders_enabled?: boolean
          coach_voice_uri?: string | null
          deen_badges_public?: boolean
          deletion_requested_at?: string | null
          dominant_foot?: string | null
          expiry_alert_channel?: string
          expiry_alert_days?: number
          friday_reminder?: boolean
          glow_mode?: boolean
          guidelines_accepted_at?: string | null
          guidelines_version_accepted?: string | null
          id?: string
          inactivity_pause_days?: number
          invite_permission?: string
          jersey_size?: string | null
          last_activity_at?: string | null
          last_reminder_week?: string | null
          legal_accepted_device?: string | null
          legal_accepted_ip?: string | null
          legal_accepted_language?: string | null
          legal_accepted_region?: string | null
          location?: string | null
          location_source?: string | null
          notif_achievements?: boolean
          notif_clubs?: boolean
          notif_deen?: boolean
          notif_digest_mode?: boolean
          notif_drops?: boolean
          notif_engagement_score?: number
          notif_host_updates?: boolean
          notif_ignored_streak?: number
          notif_mentions?: boolean
          notif_messages?: boolean
          notif_minimal_mode?: boolean
          notif_nearby?: boolean
          notif_orders?: boolean
          notif_promos?: boolean
          notif_promos_optin_at?: string | null
          notif_promos_optout_at?: string | null
          notif_quiet_end?: string | null
          notif_quiet_start?: string | null
          notif_referrals?: boolean
          notif_reversal_failure_email?: boolean
          notif_session_emails?: boolean
          notif_sessions?: boolean
          notif_silent_prayer?: boolean
          notif_support_email?: boolean
          online_status_visibility?: string
          orders_waiting_seen_at?: string | null
          phone?: string | null
          prayer_reminders_enabled?: boolean
          prayer_streak_optin?: boolean
          preferred_city?: string | null
          preferred_country?: string | null
          preferred_currency?: string | null
          privacy_accepted_at?: string | null
          privacy_version_accepted?: string | null
          ramadan_auto_detect?: boolean
          recalibration_seen?: boolean
          reminder_frequency?: string
          reminder_personality?: string
          reminder_time?: string
          reminder_timezone?: string
          reminders_enabled?: boolean
          reputation_public?: boolean
          reward_expiry_alerts_enabled?: boolean
          session_visibility?: string
          terms_accepted_at?: string | null
          terms_version_accepted?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_private_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "profiles_private_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      promo_delivery_reservations: {
        Row: {
          campaign_id: string | null
          event_key: string
          reserved_at: string
          source: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          event_key: string
          reserved_at?: string
          source: string
          user_id: string
        }
        Update: {
          campaign_id?: string | null
          event_key?: string
          reserved_at?: string
          source?: string
          user_id?: string
        }
        Relationships: []
      }
      public_payment_methods: {
        Row: {
          domain_rules: NonNullable<Json>
          duitnow_account_name: string | null
          duitnow_account_number: string | null
          duitnow_enabled: boolean
          duitnow_qr_image_url: string | null
          duitnow_ready: boolean
          hitpay_enabled: boolean
          hitpay_ready: boolean
          id: number
          updated_at: string
          whatsapp_enabled: boolean
          whatsapp_number: string | null
          whatsapp_ready: boolean
        }
        ComputedFields: never
        Insert: {
          domain_rules?: NonNullable<Json>
          duitnow_account_name?: string | null
          duitnow_account_number?: string | null
          duitnow_enabled?: boolean
          duitnow_qr_image_url?: string | null
          duitnow_ready?: boolean
          hitpay_enabled?: boolean
          hitpay_ready?: boolean
          id?: number
          updated_at?: string
          whatsapp_enabled?: boolean
          whatsapp_number?: string | null
          whatsapp_ready?: boolean
        }
        Update: {
          domain_rules?: NonNullable<Json>
          duitnow_account_name?: string | null
          duitnow_account_number?: string | null
          duitnow_enabled?: boolean
          duitnow_qr_image_url?: string | null
          duitnow_ready?: boolean
          hitpay_enabled?: boolean
          hitpay_ready?: boolean
          id?: number
          updated_at?: string
          whatsapp_enabled?: boolean
          whatsapp_number?: string | null
          whatsapp_ready?: boolean
        }
        Relationships: []
      }
      push_campaigns: {
        Row: {
          audience: NonNullable<Json>
          body: string
          cancelled_at: string | null
          category: string | null
          clicked_count: number
          created_at: string
          created_by: string | null
          deep_link_target: Json | null
          delivered_count: number
          error: string | null
          failed_count: number
          icon_url: string | null
          id: string
          image_url: string | null
          is_test: boolean
          opened_count: number
          scheduled_at: string | null
          sent_at: string | null
          sent_count: number
          status: string
          title: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          audience?: NonNullable<Json>
          body: string
          cancelled_at?: string | null
          category?: string | null
          clicked_count?: number
          created_at?: string
          created_by?: string | null
          deep_link_target?: Json | null
          delivered_count?: number
          error?: string | null
          failed_count?: number
          icon_url?: string | null
          id?: string
          image_url?: string | null
          is_test?: boolean
          opened_count?: number
          scheduled_at?: string | null
          sent_at?: string | null
          sent_count?: number
          status?: string
          title: string
          url?: string | null
        }
        Update: {
          audience?: NonNullable<Json>
          body?: string
          cancelled_at?: string | null
          category?: string | null
          clicked_count?: number
          created_at?: string
          created_by?: string | null
          deep_link_target?: Json | null
          delivered_count?: number
          error?: string | null
          failed_count?: number
          icon_url?: string | null
          id?: string
          image_url?: string | null
          is_test?: boolean
          opened_count?: number
          scheduled_at?: string | null
          sent_at?: string | null
          sent_count?: number
          status?: string
          title?: string
          url?: string | null
        }
        Relationships: []
      }
      push_dispatch_attempts: {
        Row: {
          category: string | null
          created_at: string
          error: string | null
          id: string
          invalid_token: boolean
          notification_id: string | null
          ok: boolean
          platform: string | null
          source: string | null
          status_code: number | null
          title: string | null
          token_tail: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          error?: string | null
          id?: string
          invalid_token?: boolean
          notification_id?: string | null
          ok: boolean
          platform?: string | null
          source?: string | null
          status_code?: number | null
          title?: string | null
          token_tail: string
          user_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          error?: string | null
          id?: string
          invalid_token?: boolean
          notification_id?: string | null
          ok?: boolean
          platform?: string | null
          source?: string | null
          status_code?: number | null
          title?: string | null
          token_tail?: string
          user_id?: string
        }
        Relationships: []
      }
      pwa_install_config: {
        Row: {
          aggressive_mode: boolean
          cooldown_days: number
          delay_seconds: number
          enabled: boolean
          every_visit: boolean
          id: boolean
          max_reminders: number
          min_page_views: number
          min_sessions: number
          platform_filter: string
          reminder_interval_hours: number
          subtitle: string
          title: string
          update_check_interval_seconds: number
          update_prompt_enabled: boolean
          update_subtitle: string
          update_title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aggressive_mode?: boolean
          cooldown_days?: number
          delay_seconds?: number
          enabled?: boolean
          every_visit?: boolean
          id?: boolean
          max_reminders?: number
          min_page_views?: number
          min_sessions?: number
          platform_filter?: string
          reminder_interval_hours?: number
          subtitle?: string
          title?: string
          update_check_interval_seconds?: number
          update_prompt_enabled?: boolean
          update_subtitle?: string
          update_title?: string
          updated_at?: string
        }
        Update: {
          aggressive_mode?: boolean
          cooldown_days?: number
          delay_seconds?: number
          enabled?: boolean
          every_visit?: boolean
          id?: boolean
          max_reminders?: number
          min_page_views?: number
          min_sessions?: number
          platform_filter?: string
          reminder_interval_hours?: number
          subtitle?: string
          title?: string
          update_check_interval_seconds?: number
          update_prompt_enabled?: boolean
          update_subtitle?: string
          update_title?: string
          updated_at?: string
        }
        Relationships: []
      }
      pwa_install_events: {
        Row: {
          browser: string | null
          created_at: string
          event: string
          id: string
          platform: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          browser?: string | null
          created_at?: string
          event: string
          id?: string
          platform?: string | null
          user_id?: string | null
        }
        Update: {
          browser?: string | null
          created_at?: string
          event?: string
          id?: string
          platform?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      pwa_user_install: {
        Row: {
          browser: string | null
          installed: boolean
          installed_at: string | null
          last_seen_at: string
          platform: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          browser?: string | null
          installed?: boolean
          installed_at?: string | null
          last_seen_at?: string
          platform?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          browser?: string | null
          installed?: boolean
          installed_at?: string | null
          last_seen_at?: string
          platform?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      qualifier_rules: {
        Row: {
          created_at: string
          created_by: string | null
          format: string
          season_id: string
          top_n: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          format?: string
          season_id: string
          top_n?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          format?: string
          season_id?: string
          top_n?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "qualifier_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "qualifier_rules_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: true
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      quran_cards: {
        Row: {
          arabic: string
          ayah_ref: string
          created_at: string
          id: string
          reflection: string | null
          theme: string | null
          translation: string
        }
        ComputedFields: never
        Insert: {
          arabic: string
          ayah_ref: string
          created_at?: string
          id?: string
          reflection?: string | null
          theme?: string | null
          translation: string
        }
        Update: {
          arabic?: string
          ayah_ref?: string
          created_at?: string
          id?: string
          reflection?: string | null
          theme?: string | null
          translation?: string
        }
        Relationships: []
      }
      referral_events: {
        Row: {
          created_at: string
          id: string
          milestone_paid: number
          referee_id: string
          referee_rewarded: boolean
          referrer_id: string
          referrer_rewarded: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          milestone_paid?: number
          referee_id: string
          referee_rewarded?: boolean
          referrer_id: string
          referrer_rewarded?: boolean
        }
        Update: {
          created_at?: string
          id?: string
          milestone_paid?: number
          referee_id?: string
          referee_rewarded?: boolean
          referrer_id?: string
          referrer_rewarded?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "referral_events_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "referral_events_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      referral_milestone_grants: {
        Row: {
          granted_at: string
          milestone: number
          referrer_id: string
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          milestone: number
          referrer_id: string
        }
        Update: {
          granted_at?: string
          milestone?: number
          referrer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_milestone_grants_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "referral_milestone_grants_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      refund_requests: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          idempotency_key: string
          order_id: string
          payment_id: string | null
          provider_ref: string | null
          rail_id: string
          reason: string | null
          response_payload: Json | null
          restock_eligible: boolean | null
          restock_requested: boolean | null
          settled_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          idempotency_key: string
          order_id: string
          payment_id?: string | null
          provider_ref?: string | null
          rail_id: string
          reason?: string | null
          response_payload?: Json | null
          restock_eligible?: boolean | null
          restock_requested?: boolean | null
          settled_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          idempotency_key?: string
          order_id?: string
          payment_id?: string | null
          provider_ref?: string | null
          rail_id?: string
          reason?: string | null
          response_payload?: Json | null
          restock_eligible?: boolean | null
          restock_requested?: boolean | null
          settled_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "refund_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_requests_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      reminder_events: {
        Row: {
          body: string | null
          created_at: string
          evaluated_at: string
          id: string
          next_scheduled_at: string | null
          personality: string | null
          reason: string
          status: string
          title: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          evaluated_at?: string
          id?: string
          next_scheduled_at?: string | null
          personality?: string | null
          reason: string
          status: string
          title?: string | null
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          evaluated_at?: string
          id?: string
          next_scheduled_at?: string | null
          personality?: string | null
          reason?: string
          status?: string
          title?: string | null
          user_id?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          reason: string
          reporter_id: string
          resolution_note: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["report_status"]
          target_id: string
          target_type: Database["public"]["Enums"]["report_target_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          reason: string
          reporter_id: string
          resolution_note?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_id: string
          target_type: Database["public"]["Enums"]["report_target_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          reason?: string
          reporter_id?: string
          resolution_note?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_id?: string
          target_type?: Database["public"]["Enums"]["report_target_type"]
          updated_at?: string
        }
        Relationships: []
      }
      reserved_slugs: {
        Row: {
          created_at: string
          reason: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          reason?: string
          slug: string
        }
        Update: {
          created_at?: string
          reason?: string
          slug?: string
        }
        Relationships: []
      }
      reviews: {
        Row: {
          admin_reply: string | null
          admin_reply_by: string | null
          body: string | null
          created_at: string
          helpful_count: number
          id: string
          moderated_at: string | null
          moderation_reason: string | null
          order_id: string | null
          photo_url: string | null
          product_id: string
          rating: number
          replied_at: string | null
          status: string
          updated_at: string
          user_id: string
          verified_kind: string
        }
        ComputedFields: never
        Insert: {
          admin_reply?: string | null
          admin_reply_by?: string | null
          body?: string | null
          created_at?: string
          helpful_count?: number
          id?: string
          moderated_at?: string | null
          moderation_reason?: string | null
          order_id?: string | null
          photo_url?: string | null
          product_id: string
          rating: number
          replied_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
          verified_kind?: string
        }
        Update: {
          admin_reply?: string | null
          admin_reply_by?: string | null
          body?: string | null
          created_at?: string
          helpful_count?: number
          id?: string
          moderated_at?: string | null
          moderation_reason?: string | null
          order_id?: string | null
          photo_url?: string | null
          product_id?: string
          rating?: number
          replied_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          verified_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_admin_reply_by_fkey"
            columns: ["admin_reply_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews_helpful_votes: {
        Row: {
          created_at: string
          review_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          review_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          review_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_helpful_votes_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_helpful_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      reward_points_ledger: {
        Row: {
          created_at: string
          delta: number
          id: string
          metadata: NonNullable<Json>
          ref_id: string | null
          ref_type: string | null
          source: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delta: number
          id?: string
          metadata?: NonNullable<Json>
          ref_id?: string | null
          ref_type?: string | null
          source: string
          user_id: string
        }
        Update: {
          created_at?: string
          delta?: number
          id?: string
          metadata?: NonNullable<Json>
          ref_id?: string | null
          ref_type?: string | null
          source?: string
          user_id?: string
        }
        Relationships: []
      }
      reward_unlocks: {
        Row: {
          expires_at: string | null
          id: string
          label: string
          level: number
          percent: number
          reward_code: string
          unlocked_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          id?: string
          label: string
          level: number
          percent: number
          reward_code: string
          unlocked_at?: string
          user_id: string
        }
        Update: {
          expires_at?: string | null
          id?: string
          label?: string
          level?: number
          percent?: number
          reward_code?: string
          unlocked_at?: string
          user_id?: string
        }
        Relationships: []
      }
      scan_audit_log: {
        Row: {
          created_at: string
          id: string
          message: string | null
          participant_id: string | null
          payload_excerpt: string | null
          reason: string
          scanner_id: string | null
          session_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message?: string | null
          participant_id?: string | null
          payload_excerpt?: string | null
          reason: string
          scanner_id?: string | null
          session_id: string
          source?: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string | null
          participant_id?: string | null
          payload_excerpt?: string | null
          reason?: string
          scanner_id?: string | null
          session_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "scan_audit_log_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      season_close_jobs: {
        Row: {
          attempts: number
          created_at: string
          dedupe_key: string
          id: string
          last_error: string | null
          max_attempts: number
          season_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          dedupe_key: string
          id?: string
          last_error?: string | null
          max_attempts?: number
          season_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dedupe_key?: string
          id?: string
          last_error?: string | null
          max_attempts?: number
          season_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "season_close_jobs_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      seo_finding_approvals: {
        Row: {
          approved_at: string
          approver_id: string
          approver_label: string
          finding_id: string
          id: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string
          approver_id: string
          approver_label: string
          finding_id: string
          id?: string
          notes?: string | null
        }
        Update: {
          approved_at?: string
          approver_id?: string
          approver_label?: string
          finding_id?: string
          id?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "seo_finding_approvals_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      seo_index_inspections: {
        Row: {
          coverage_state: string | null
          google_canonical: string | null
          inspected_at: string
          last_crawl_time: string | null
          robots_txt_state: string | null
          source: string
          url: string
          user_canonical: string | null
          verdict: string
        }
        ComputedFields: never
        Insert: {
          coverage_state?: string | null
          google_canonical?: string | null
          inspected_at?: string
          last_crawl_time?: string | null
          robots_txt_state?: string | null
          source?: string
          url: string
          user_canonical?: string | null
          verdict: string
        }
        Update: {
          coverage_state?: string | null
          google_canonical?: string | null
          inspected_at?: string
          last_crawl_time?: string | null
          robots_txt_state?: string | null
          source?: string
          url?: string
          user_canonical?: string | null
          verdict?: string
        }
        Relationships: []
      }
      session_access_request_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          new_status: string
          previous_status: string
          request_id: string
          requester_id: string
          session_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          new_status: string
          previous_status: string
          request_id: string
          requester_id: string
          session_id: string
          source?: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          new_status?: string
          previous_status?: string
          request_id?: string
          requester_id?: string
          session_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_access_request_audit_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "session_access_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_access_request_audit_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_access_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          message: string | null
          session_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          message?: string | null
          session_id: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          message?: string | null
          session_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_access_requests_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_arena_finalization_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          final_game_number: number | null
          final_left_label: string | null
          final_left_score: number | null
          final_right_label: string | null
          final_right_score: number | null
          finalized_at: string
          id: string
          session_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          actor_id: string
          created_at?: string
          final_game_number?: number | null
          final_left_label?: string | null
          final_left_score?: number | null
          final_right_label?: string | null
          final_right_score?: number | null
          finalized_at: string
          id?: string
          session_id: string
          source?: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          final_game_number?: number | null
          final_left_label?: string | null
          final_left_score?: number | null
          final_right_label?: string | null
          final_right_score?: number | null
          finalized_at?: string
          id?: string
          session_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_arena_finalization_audit_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_attendance_claims: {
        Row: {
          created_at: string
          id: string
          review_id: string
          session_id: string
          source: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          review_id: string
          session_id: string
          source?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          review_id?: string
          session_id?: string
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_attendance_claims_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: true
            referencedRelation: "session_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_attendance_claims_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_attendance_claims_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      session_call_attempts: {
        Row: {
          answer: string | null
          bland_call_id: string | null
          created_at: string
          id: string
          session_id: string
          status: string
          summary: string | null
          try_number: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          bland_call_id?: string | null
          created_at?: string
          id?: string
          session_id: string
          status: string
          summary?: string | null
          try_number?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          answer?: string | null
          bland_call_id?: string | null
          created_at?: string
          id?: string
          session_id?: string
          status?: string
          summary?: string | null
          try_number?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_call_attempts_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_change_log: {
        Row: {
          actor_id: string
          client_request_id: string | null
          created_at: string
          field: string
          id: string
          new_value: string | null
          prev_value: string | null
          priority: string
          session_id: string
          summary: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          client_request_id?: string | null
          created_at?: string
          field: string
          id?: string
          new_value?: string | null
          prev_value?: string | null
          priority?: string
          session_id: string
          summary: string
        }
        Update: {
          actor_id?: string
          client_request_id?: string | null
          created_at?: string
          field?: string
          id?: string
          new_value?: string | null
          prev_value?: string | null
          priority?: string
          session_id?: string
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_change_log_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_chat_messages: {
        Row: {
          body: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          duration_ms: number | null
          id: string
          is_announcement: boolean
          is_pinned: boolean
          kind: Database["public"]["Enums"]["chat_kind"]
          media_height: number | null
          media_url: string | null
          media_width: number | null
          reply_to: string | null
          reply_to_id: string | null
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          duration_ms?: number | null
          id?: string
          is_announcement?: boolean
          is_pinned?: boolean
          kind?: Database["public"]["Enums"]["chat_kind"]
          media_height?: number | null
          media_url?: string | null
          media_width?: number | null
          reply_to?: string | null
          reply_to_id?: string | null
          session_id: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          duration_ms?: number | null
          id?: string
          is_announcement?: boolean
          is_pinned?: boolean
          kind?: Database["public"]["Enums"]["chat_kind"]
          media_height?: number | null
          media_url?: string | null
          media_width?: number | null
          reply_to?: string | null
          reply_to_id?: string | null
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_chat_messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "session_chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_chat_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "session_chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_chat_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_chat_moderation_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          new_state: string | null
          prev_state: string | null
          session_id: string
          source: string
          target_message_id: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          new_state?: string | null
          prev_state?: string | null
          session_id: string
          source?: string
          target_message_id?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          new_state?: string | null
          prev_state?: string | null
          session_id?: string
          source?: string
          target_message_id?: string | null
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_chat_moderation_audit_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_chat_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_chat_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "session_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      session_chat_reads: {
        Row: {
          last_read_at: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_read_at?: string
          session_id: string
          user_id: string
        }
        Update: {
          last_read_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      session_checkin_secrets: {
        Row: {
          created_at: string
          secret: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          secret: string
          session_id: string
        }
        Update: {
          created_at?: string
          secret?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_checkin_secrets_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_co_hosts: {
        Row: {
          created_at: string
          granted_by: string
          id: string
          revoked_at: string | null
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by: string
          id?: string
          revoked_at?: string | null
          session_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string
          id?: string
          revoked_at?: string | null
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_co_hosts_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_co_hosts_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_co_hosts_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_co_hosts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_co_hosts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      session_dm_messages: {
        Row: {
          body: string | null
          created_at: string
          hidden_at: string | null
          hidden_by: string | null
          hidden_reason: string | null
          id: string
          media_url: string | null
          participant_user_id: string
          reply_to: string | null
          sender_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          media_url?: string | null
          participant_user_id: string
          reply_to?: string | null
          sender_id: string
          session_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          media_url?: string | null
          participant_user_id?: string
          reply_to?: string | null
          sender_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_dm_messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "session_dm_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_dm_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_dm_reads: {
        Row: {
          created_at: string
          id: string
          last_read_at: string
          peer_user_id: string
          reader_user_id: string
          session_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_read_at?: string
          peer_user_id: string
          reader_user_id: string
          session_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_read_at?: string
          peer_user_id?: string
          reader_user_id?: string
          session_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      session_email_dispatches: {
        Row: {
          created_at: string
          host_id: string | null
          id: string
          idempotency_key: string | null
          is_test: boolean
          message_id: string | null
          reason: string | null
          recipient_email: string | null
          recipient_user_id: string | null
          session_id: string
          source: string
          status: string
          template_name: string
          window_key: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          host_id?: string | null
          id?: string
          idempotency_key?: string | null
          is_test?: boolean
          message_id?: string | null
          reason?: string | null
          recipient_email?: string | null
          recipient_user_id?: string | null
          session_id: string
          source?: string
          status?: string
          template_name: string
          window_key?: string | null
        }
        Update: {
          created_at?: string
          host_id?: string | null
          id?: string
          idempotency_key?: string | null
          is_test?: boolean
          message_id?: string | null
          reason?: string | null
          recipient_email?: string | null
          recipient_user_id?: string | null
          session_id?: string
          source?: string
          status?: string
          template_name?: string
          window_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_email_dispatches_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_fixtures: {
        Row: {
          generated_at: string
          generated_by: string
          generation_method: string
          id: string
          published_at: string | null
          session_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          generated_at?: string
          generated_by: string
          generation_method: string
          id?: string
          published_at?: string | null
          session_id: string
          version?: number
        }
        Update: {
          generated_at?: string
          generated_by?: string
          generation_method?: string
          id?: string
          published_at?: string | null
          session_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "session_fixtures_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_fixtures_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_game_log: {
        Row: {
          ended_at: string
          game_number: number
          id: string
          left_label: string
          left_score: number
          left_team_id: string | null
          mvp_user_id: string | null
          right_label: string
          right_score: number
          right_team_id: string | null
          session_id: string
          winner_side: string | null
          winner_team_id: string | null
        }
        ComputedFields: never
        Insert: {
          ended_at?: string
          game_number: number
          id?: string
          left_label: string
          left_score: number
          left_team_id?: string | null
          mvp_user_id?: string | null
          right_label: string
          right_score: number
          right_team_id?: string | null
          session_id: string
          winner_side?: string | null
          winner_team_id?: string | null
        }
        Update: {
          ended_at?: string
          game_number?: number
          id?: string
          left_label?: string
          left_score?: number
          left_team_id?: string | null
          mvp_user_id?: string | null
          right_label?: string
          right_score?: number
          right_team_id?: string | null
          session_id?: string
          winner_side?: string | null
          winner_team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_game_log_left_team_id_fkey"
            columns: ["left_team_id"]
            isOneToOne: false
            referencedRelation: "session_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_game_log_mvp_user_id_fkey"
            columns: ["mvp_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_game_log_right_team_id_fkey"
            columns: ["right_team_id"]
            isOneToOne: false
            referencedRelation: "session_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_game_log_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_game_log_winner_team_id_fkey"
            columns: ["winner_team_id"]
            isOneToOne: false
            referencedRelation: "session_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      session_goals: {
        Row: {
          assist_user_id: string | null
          created_at: string
          created_by: string
          game_log_id: string | null
          game_number: number
          id: string
          scorer_user_id: string | null
          session_id: string
          side: string
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          assist_user_id?: string | null
          created_at?: string
          created_by: string
          game_log_id?: string | null
          game_number: number
          id?: string
          scorer_user_id?: string | null
          session_id: string
          side: string
          team_id?: string | null
        }
        Update: {
          assist_user_id?: string | null
          created_at?: string
          created_by?: string
          game_log_id?: string | null
          game_number?: number
          id?: string
          scorer_user_id?: string | null
          session_id?: string
          side?: string
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_goals_assist_user_id_fkey"
            columns: ["assist_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_goals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_goals_game_log_id_fkey"
            columns: ["game_log_id"]
            isOneToOne: false
            referencedRelation: "session_game_log"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_goals_scorer_user_id_fkey"
            columns: ["scorer_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_goals_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_goals_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "session_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      session_host_email_quota_slots: {
        Row: {
          batch_key: string
          claimed_at: string
          host_id: string
          id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          batch_key: string
          claimed_at?: string
          host_id: string
          id?: string
          session_id: string
        }
        Update: {
          batch_key?: string
          claimed_at?: string
          host_id?: string
          id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_host_email_quota_slots_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_host_whatsapp_consents: {
        Row: {
          host_user_id: string
          opted_in: boolean
          opted_in_at: string | null
          revoked_at: string | null
          session_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          host_user_id: string
          opted_in?: boolean
          opted_in_at?: string | null
          revoked_at?: string | null
          session_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          host_user_id?: string
          opted_in?: boolean
          opted_in_at?: string | null
          revoked_at?: string | null
          session_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_host_whatsapp_consents_host_user_id_fkey"
            columns: ["host_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_host_whatsapp_consents_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_host_whatsapp_consents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      session_host_whatsapp_contact_audit: {
        Row: {
          action: string
          actor_host_id: string
          created_at: string
          id: string
          session_id: string
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_host_id: string
          created_at?: string
          id?: string
          session_id: string
          target_user_id: string
        }
        Update: {
          action?: string
          actor_host_id?: string
          created_at?: string
          id?: string
          session_id?: string
          target_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_host_whatsapp_contact_audit_actor_host_id_fkey"
            columns: ["actor_host_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_host_whatsapp_contact_audit_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_host_whatsapp_contact_audit_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      session_invite_joins: {
        Row: {
          id: string
          invite_id: string
          joined_at: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          invite_id: string
          joined_at?: string
          session_id: string
          user_id: string
        }
        Update: {
          id?: string
          invite_id?: string
          joined_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_invite_joins_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "session_invites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_invite_joins_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_invites: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string | null
          id: string
          invited_user_id: string | null
          last_used_at: string | null
          revoked_at: string | null
          revoked_by: string | null
          session_id: string
          token: string | null
          used_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string | null
          id?: string
          invited_user_id?: string | null
          last_used_at?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          session_id: string
          token?: string | null
          used_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string | null
          id?: string
          invited_user_id?: string | null
          last_used_at?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          session_id?: string
          token?: string | null
          used_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "session_invites_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_lineup_settings: {
        Row: {
          enabled: boolean
          formation: string
          position_limits: NonNullable<Json>
          session_id: string
          team_count: number
          teams: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          formation: string
          position_limits?: NonNullable<Json>
          session_id: string
          team_count?: number
          teams?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          formation?: string
          position_limits?: NonNullable<Json>
          session_id?: string
          team_count?: number
          teams?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_lineup_settings_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_lineup_spots: {
        Row: {
          created_at: string
          id: string
          moved_by: string | null
          session_id: string
          slot_key: string
          team_index: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          moved_by?: string | null
          session_id: string
          slot_key: string
          team_index: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          moved_by?: string | null
          session_id?: string
          slot_key?: string
          team_index?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_lineup_spots_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_lineup_spots_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      session_match_state: {
        Row: {
          accumulated_paused_ms: number
          buzzer: string
          duration_seconds: number
          finalized_at: string | null
          game_number: number
          left_color: string
          left_label: string
          left_score: number
          left_team_id: string | null
          right_color: string
          right_label: string
          right_score: number
          right_team_id: string | null
          session_id: string
          started_at_ms: number | null
          status: string
          theme: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          accumulated_paused_ms?: number
          buzzer?: string
          duration_seconds?: number
          finalized_at?: string | null
          game_number?: number
          left_color?: string
          left_label?: string
          left_score?: number
          left_team_id?: string | null
          right_color?: string
          right_label?: string
          right_score?: number
          right_team_id?: string | null
          session_id: string
          started_at_ms?: number | null
          status?: string
          theme?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          accumulated_paused_ms?: number
          buzzer?: string
          duration_seconds?: number
          finalized_at?: string | null
          game_number?: number
          left_color?: string
          left_label?: string
          left_score?: number
          left_team_id?: string | null
          right_color?: string
          right_label?: string
          right_score?: number
          right_team_id?: string | null
          session_id?: string
          started_at_ms?: number | null
          status?: string
          theme?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_match_state_left_team_id_fkey"
            columns: ["left_team_id"]
            isOneToOne: false
            referencedRelation: "session_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_match_state_right_team_id_fkey"
            columns: ["right_team_id"]
            isOneToOne: false
            referencedRelation: "session_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_match_state_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_match_state_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      session_memories: {
        Row: {
          archived_at: string
          attendance_count: number
          highlights: NonNullable<Json>
          mvp_user_id: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string
          attendance_count?: number
          highlights?: NonNullable<Json>
          mvp_user_id?: string | null
          session_id: string
        }
        Update: {
          archived_at?: string
          attendance_count?: number
          highlights?: NonNullable<Json>
          mvp_user_id?: string | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_memories_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_mvp_awards: {
        Row: {
          ai_suggested: boolean
          awarded_by: string
          category: Database["public"]["Enums"]["mvp_category"]
          created_at: string
          id: string
          reason: string | null
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_suggested?: boolean
          awarded_by: string
          category: Database["public"]["Enums"]["mvp_category"]
          created_at?: string
          id?: string
          reason?: string | null
          session_id: string
          user_id: string
        }
        Update: {
          ai_suggested?: boolean
          awarded_by?: string
          category?: Database["public"]["Enums"]["mvp_category"]
          created_at?: string
          id?: string
          reason?: string | null
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_mvp_awards_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_mvp_votes: {
        Row: {
          created_at: string
          game_number: number | null
          id: string
          nominee_user_id: string
          session_id: string
          voter_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          game_number?: number | null
          id?: string
          nominee_user_id: string
          session_id: string
          voter_user_id: string
        }
        Update: {
          created_at?: string
          game_number?: number | null
          id?: string
          nominee_user_id?: string
          session_id?: string
          voter_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_mvp_votes_nominee_user_id_fkey"
            columns: ["nominee_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_mvp_votes_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_mvp_votes_voter_user_id_fkey"
            columns: ["voter_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      session_participant_moderation_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          new_moderation_status: string | null
          new_participant_status: string | null
          prev_moderation_status: string | null
          prev_participant_status: string | null
          revoked_nonce_count: number
          session_id: string
          source: string
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          new_moderation_status?: string | null
          new_participant_status?: string | null
          prev_moderation_status?: string | null
          prev_participant_status?: string | null
          revoked_nonce_count?: number
          session_id: string
          source?: string
          target_user_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          new_moderation_status?: string | null
          new_participant_status?: string | null
          prev_moderation_status?: string | null
          prev_participant_status?: string | null
          revoked_nonce_count?: number
          session_id?: string
          source?: string
          target_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_participant_moderation_audit_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_participant_sides: {
        Row: {
          assigned_at: string
          session_id: string
          side: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          session_id: string
          side?: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          session_id?: string
          side?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_participant_sides_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_participant_sides_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      session_participants: {
        Row: {
          attended_at: string | null
          confirmed_at: string | null
          id: string
          joined_at: string
          last_payment_id: string | null
          moderated_at: string | null
          moderated_by: string | null
          moderation_reason: string | null
          moderation_status: string
          position: string | null
          promoted_at: string | null
          reconfirmed_at: string | null
          reference_id: string | null
          rsvp_at: string | null
          rsvp_eta_min: number | null
          rsvp_status: string
          session_id: string
          status: Database["public"]["Enums"]["participant_status"]
          user_id: string
          venue_type_at_attended: string | null
          weather_tone_at_attended: string | null
        }
        ComputedFields: never
        Insert: {
          attended_at?: string | null
          confirmed_at?: string | null
          id?: string
          joined_at?: string
          last_payment_id?: string | null
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          moderation_status?: string
          position?: string | null
          promoted_at?: string | null
          reconfirmed_at?: string | null
          reference_id?: string | null
          rsvp_at?: string | null
          rsvp_eta_min?: number | null
          rsvp_status?: string
          session_id: string
          status?: Database["public"]["Enums"]["participant_status"]
          user_id: string
          venue_type_at_attended?: string | null
          weather_tone_at_attended?: string | null
        }
        Update: {
          attended_at?: string | null
          confirmed_at?: string | null
          id?: string
          joined_at?: string
          last_payment_id?: string | null
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          moderation_status?: string
          position?: string | null
          promoted_at?: string | null
          reconfirmed_at?: string | null
          reference_id?: string | null
          rsvp_at?: string | null
          rsvp_eta_min?: number | null
          rsvp_status?: string
          session_id?: string
          status?: Database["public"]["Enums"]["participant_status"]
          user_id?: string
          venue_type_at_attended?: string | null
          weather_tone_at_attended?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_poll_votes: {
        Row: {
          created_at: string
          option_index: number
          poll_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          option_index: number
          poll_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          option_index?: number
          poll_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_poll_votes_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "session_poll_results"
            referencedColumns: ["poll_id"]
          },
          {
            foreignKeyName: "session_poll_votes_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "session_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      session_polls: {
        Row: {
          closed_at: string | null
          closes_at: string | null
          created_at: string
          created_by: string
          id: string
          options: NonNullable<Json>
          question: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closes_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          options?: NonNullable<Json>
          question: string
          session_id: string
        }
        Update: {
          closed_at?: string | null
          closes_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          options?: NonNullable<Json>
          question?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_polls_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_private_links: {
        Row: {
          session_id: string
          updated_at: string
          updated_by: string | null
          whatsapp_group_url: string
        }
        ComputedFields: never
        Insert: {
          session_id: string
          updated_at?: string
          updated_by?: string | null
          whatsapp_group_url: string
        }
        Update: {
          session_id?: string
          updated_at?: string
          updated_by?: string | null
          whatsapp_group_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_private_links_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_qr_nonces: {
        Row: {
          consumed_at: string | null
          expires_at: string
          id: string
          issued_at: string
          nonce: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          expires_at: string
          id?: string
          issued_at?: string
          nonce: string
          session_id: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          expires_at?: string
          id?: string
          issued_at?: string
          nonce?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_qr_nonces_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_qr_scan_attempts: {
        Row: {
          created_at: string
          id: string
          nonce: string | null
          reason: string | null
          scanner_id: string
          session_id: string
          success: boolean
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nonce?: string | null
          reason?: string | null
          scanner_id: string
          session_id: string
          success?: boolean
          target_user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          nonce?: string | null
          reason?: string | null
          scanner_id?: string
          session_id?: string
          success?: boolean
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_qr_scan_attempts_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_recurrence_rollover_audit: {
        Row: {
          action: string
          created_at: string
          id: number
          next_session_id: string | null
          note: string | null
          root_session_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: number
          next_session_id?: string | null
          note?: string | null
          root_session_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: number
          next_session_id?: string | null
          note?: string | null
          root_session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_recurrence_rollover_audit_next_session_id_fkey"
            columns: ["next_session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_recurrence_rollover_audit_root_session_id_fkey"
            columns: ["root_session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_review_reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          reporter_id: string
          review_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          review_id: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_review_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_review_reports_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "session_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      session_reviews: {
        Row: {
          claim_token_hash: string | null
          consent_public: boolean
          created_at: string
          deleted_at: string | null
          guest_email_hash: string | null
          guest_name: string | null
          host_id: string
          host_replied_at: string | null
          host_reply: string | null
          id: string
          ip_hash: string | null
          moderated_at: string | null
          moderated_by: string | null
          moderation_reason: string | null
          review_text: string
          reviewer_id: string | null
          reviewer_kind: string
          session_id: string
          stars: number
          status: string
          tags: string[]
          verified_attendance: boolean
        }
        ComputedFields: never
        Insert: {
          claim_token_hash?: string | null
          consent_public?: boolean
          created_at?: string
          deleted_at?: string | null
          guest_email_hash?: string | null
          guest_name?: string | null
          host_id: string
          host_replied_at?: string | null
          host_reply?: string | null
          id?: string
          ip_hash?: string | null
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          review_text?: string
          reviewer_id?: string | null
          reviewer_kind?: string
          session_id: string
          stars: number
          status?: string
          tags?: string[]
          verified_attendance?: boolean
        }
        Update: {
          claim_token_hash?: string | null
          consent_public?: boolean
          created_at?: string
          deleted_at?: string | null
          guest_email_hash?: string | null
          guest_name?: string | null
          host_id?: string
          host_replied_at?: string | null
          host_reply?: string | null
          id?: string
          ip_hash?: string | null
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          review_text?: string
          reviewer_id?: string | null
          reviewer_kind?: string
          session_id?: string
          stars?: number
          status?: string
          tags?: string[]
          verified_attendance?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "session_reviews_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_reviews_moderated_by_fkey"
            columns: ["moderated_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_reviews_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_scorekeepers: {
        Row: {
          created_at: string
          granted_by: string
          id: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by: string
          id?: string
          session_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string
          id?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_scorekeepers_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_scorekeepers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_scorekeepers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      session_slug_aliases: {
        Row: {
          retired_at: string
          retired_by: string | null
          session_id: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          retired_at?: string
          retired_by?: string | null
          session_id: string
          slug: string
        }
        Update: {
          retired_at?: string
          retired_by?: string | null
          session_id?: string
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_slug_aliases_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_split_halves: {
        Row: {
          created_at: string
          halves_count: number
          segment_minutes_note: number | null
          session_id: string
          tiers_cents: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          halves_count: number
          segment_minutes_note?: number | null
          session_id: string
          tiers_cents: NonNullable<Json>
        }
        Update: {
          created_at?: string
          halves_count?: number
          segment_minutes_note?: number | null
          session_id?: string
          tiers_cents?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "session_split_halves_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_split_halves_attestations: {
        Row: {
          action: string
          actor_user_id: string
          expires_at: string
          full_amount_cents: number
          id: string
          issued_at: string
          payment_qr_url: string | null
          request_args: NonNullable<Json>
          session_id: string | null
          verified_qr_sha256: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id: string
          expires_at?: string
          full_amount_cents: number
          id?: string
          issued_at?: string
          payment_qr_url?: string | null
          request_args: NonNullable<Json>
          session_id?: string | null
          verified_qr_sha256?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string
          expires_at?: string
          full_amount_cents?: number
          id?: string
          issued_at?: string
          payment_qr_url?: string | null
          request_args?: NonNullable<Json>
          session_id?: string | null
          verified_qr_sha256?: string | null
        }
        Relationships: []
      }
      session_split_halves_bookings: {
        Row: {
          amount_cents_snapshot: number
          halves_selected: number
          selected_at: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents_snapshot: number
          halves_selected: number
          selected_at?: string
          session_id: string
          user_id: string
        }
        Update: {
          amount_cents_snapshot?: number
          halves_selected?: number
          selected_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_split_halves_bookings_session_id_user_id_fkey"
            columns: ["session_id", "user_id"]
            isOneToOne: true
            referencedRelation: "session_participants"
            referencedColumns: ["session_id", "user_id"]
          },
          {
            foreignKeyName: "session_split_halves_bookings_session_id_user_id_fkey"
            columns: ["session_id", "user_id"]
            isOneToOne: true
            referencedRelation: "session_participants_host"
            referencedColumns: ["session_id", "user_id"]
          },
        ]
      }
      session_status_backfill_20261213: {
        Row: {
          captured_at: string | null
          id: string | null
          prev_status: Database["public"]["Enums"]["session_status"] | null
        }
        ComputedFields: never
        Insert: {
          captured_at?: string | null
          id?: string | null
          prev_status?: Database["public"]["Enums"]["session_status"] | null
        }
        Update: {
          captured_at?: string | null
          id?: string | null
          prev_status?: Database["public"]["Enums"]["session_status"] | null
        }
        Relationships: []
      }
      session_team_members: {
        Row: {
          fixture_id: string
          id: string
          is_bench: boolean
          joined_team_at: string
          session_id: string
          team_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          fixture_id: string
          id?: string
          is_bench?: boolean
          joined_team_at?: string
          session_id: string
          team_id?: string | null
          user_id: string
        }
        Update: {
          fixture_id?: string
          id?: string
          is_bench?: boolean
          joined_team_at?: string
          session_id?: string
          team_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_team_members_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "session_fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_team_members_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "session_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_team_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      session_team_switch_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          fixture_id: string
          from_team_id: string | null
          id: string
          reason: string | null
          requester_user_id: string
          session_id: string
          status: string
          to_team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          fixture_id: string
          from_team_id?: string | null
          id?: string
          reason?: string | null
          requester_user_id: string
          session_id: string
          status?: string
          to_team_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          fixture_id?: string
          from_team_id?: string | null
          id?: string
          reason?: string | null
          requester_user_id?: string
          session_id?: string
          status?: string
          to_team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_team_switch_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_team_switch_requests_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "session_fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_team_switch_requests_from_team_id_fkey"
            columns: ["from_team_id"]
            isOneToOne: false
            referencedRelation: "session_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_team_switch_requests_requester_user_id_fkey"
            columns: ["requester_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_team_switch_requests_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_team_switch_requests_to_team_id_fkey"
            columns: ["to_team_id"]
            isOneToOne: false
            referencedRelation: "session_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      session_teams: {
        Row: {
          captain_user_id: string | null
          fixture_id: string
          id: string
          session_id: string
          team_color: string
          team_index: number
          team_name: string
        }
        ComputedFields: never
        Insert: {
          captain_user_id?: string | null
          fixture_id: string
          id?: string
          session_id: string
          team_color?: string
          team_index: number
          team_name: string
        }
        Update: {
          captain_user_id?: string | null
          fixture_id?: string
          id?: string
          session_id?: string
          team_color?: string
          team_index?: number
          team_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_teams_captain_user_id_fkey"
            columns: ["captain_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_teams_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "session_fixtures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_teams_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_validation_celebrations: {
        Row: {
          celebrated_at: string
          host_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          celebrated_at?: string
          host_id: string
          session_id: string
        }
        Update: {
          celebrated_at?: string
          host_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_validation_celebrations_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "session_validation_celebrations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_views: {
        Row: {
          id: string
          session_id: string
          user_id: string
          viewed_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          session_id: string
          user_id: string
          viewed_at?: string
        }
        Update: {
          id?: string
          session_id?: string
          user_id?: string
          viewed_at?: string
        }
        Relationships: []
      }
      sessions: {
        Row: {
          access: string
          ai_calls_enabled: boolean
          auto_release_unconfirmed: boolean
          away_club_id: string | null
          capacity: number
          chat_archived_at: string | null
          chat_ended_summary: Json | null
          chat_locked_at: string | null
          chat_read_only: boolean
          chat_status: string
          chat_unlocked_until: string | null
          city: string | null
          club_id: string | null
          country_code: string | null
          created_at: string
          currency: string
          description: string | null
          end_at: string | null
          featured: boolean
          fee_cents: number
          flex_match_id: string | null
          game_template: string | null
          gender: string | null
          geofence_m: number
          golden_source: string | null
          home_club_id: string | null
          host_id: string
          id: string
          include_host: boolean
          is_golden: boolean
          joins_locked: boolean
          lat: number | null
          lng: number | null
          min_confirmed: number | null
          min_games_per_team: number | null
          min_skill: Database["public"]["Enums"]["skill_level"] | null
          mvp_resolved_at: string | null
          mvp_user_id: string | null
          mvp_voting_closes_at: string | null
          parent_session_id: string | null
          payment_qr_url: string | null
          payment_qr_verified: boolean
          payment_verification_enabled: boolean
          photographer: boolean
          pinned_message_id: string | null
          play_format: string | null
          qr_token: string | null
          recap_text: string | null
          recurrence_rule: string | null
          series_index: number | null
          slug: string | null
          slug_updated_at: string | null
          sport_id: string | null
          sport_settings: NonNullable<Json>
          spotlight_expires_at: string | null
          start_at: string
          status: Database["public"]["Enums"]["session_status"]
          title: string
          updated_at: string
          venue_address: string | null
          venue_id: string | null
          venue_name: string | null
          venue_type: string
          visibility: Database["public"]["Enums"]["session_visibility"]
        }
        ComputedFields: never
        Insert: {
          access?: string
          ai_calls_enabled?: boolean
          auto_release_unconfirmed?: boolean
          away_club_id?: string | null
          capacity?: number
          chat_archived_at?: string | null
          chat_ended_summary?: Json | null
          chat_locked_at?: string | null
          chat_read_only?: boolean
          chat_status?: string
          chat_unlocked_until?: string | null
          city?: string | null
          club_id?: string | null
          country_code?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          end_at?: string | null
          featured?: boolean
          fee_cents?: number
          flex_match_id?: string | null
          game_template?: string | null
          gender?: string | null
          geofence_m?: number
          golden_source?: string | null
          home_club_id?: string | null
          host_id: string
          id?: string
          include_host?: boolean
          is_golden?: boolean
          joins_locked?: boolean
          lat?: number | null
          lng?: number | null
          min_confirmed?: number | null
          min_games_per_team?: number | null
          min_skill?: Database["public"]["Enums"]["skill_level"] | null
          mvp_resolved_at?: string | null
          mvp_user_id?: string | null
          mvp_voting_closes_at?: string | null
          parent_session_id?: string | null
          payment_qr_url?: string | null
          payment_qr_verified?: boolean
          payment_verification_enabled?: boolean
          photographer?: boolean
          pinned_message_id?: string | null
          play_format?: string | null
          qr_token?: string | null
          recap_text?: string | null
          recurrence_rule?: string | null
          series_index?: number | null
          slug?: string | null
          slug_updated_at?: string | null
          sport_id?: string | null
          sport_settings?: NonNullable<Json>
          spotlight_expires_at?: string | null
          start_at: string
          status?: Database["public"]["Enums"]["session_status"]
          title: string
          updated_at?: string
          venue_address?: string | null
          venue_id?: string | null
          venue_name?: string | null
          venue_type?: string
          visibility?: Database["public"]["Enums"]["session_visibility"]
        }
        Update: {
          access?: string
          ai_calls_enabled?: boolean
          auto_release_unconfirmed?: boolean
          away_club_id?: string | null
          capacity?: number
          chat_archived_at?: string | null
          chat_ended_summary?: Json | null
          chat_locked_at?: string | null
          chat_read_only?: boolean
          chat_status?: string
          chat_unlocked_until?: string | null
          city?: string | null
          club_id?: string | null
          country_code?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          end_at?: string | null
          featured?: boolean
          fee_cents?: number
          flex_match_id?: string | null
          game_template?: string | null
          gender?: string | null
          geofence_m?: number
          golden_source?: string | null
          home_club_id?: string | null
          host_id?: string
          id?: string
          include_host?: boolean
          is_golden?: boolean
          joins_locked?: boolean
          lat?: number | null
          lng?: number | null
          min_confirmed?: number | null
          min_games_per_team?: number | null
          min_skill?: Database["public"]["Enums"]["skill_level"] | null
          mvp_resolved_at?: string | null
          mvp_user_id?: string | null
          mvp_voting_closes_at?: string | null
          parent_session_id?: string | null
          payment_qr_url?: string | null
          payment_qr_verified?: boolean
          payment_verification_enabled?: boolean
          photographer?: boolean
          pinned_message_id?: string | null
          play_format?: string | null
          qr_token?: string | null
          recap_text?: string | null
          recurrence_rule?: string | null
          series_index?: number | null
          slug?: string | null
          slug_updated_at?: string | null
          sport_id?: string | null
          sport_settings?: NonNullable<Json>
          spotlight_expires_at?: string | null
          start_at?: string
          status?: Database["public"]["Enums"]["session_status"]
          title?: string
          updated_at?: string
          venue_address?: string | null
          venue_id?: string | null
          venue_name?: string | null
          venue_type?: string
          visibility?: Database["public"]["Enums"]["session_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "sessions_away_club_id_fkey"
            columns: ["away_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_flex_match_id_fkey"
            columns: ["flex_match_id"]
            isOneToOne: false
            referencedRelation: "flex_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_home_club_id_fkey"
            columns: ["home_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_mvp_user_id_fkey"
            columns: ["mvp_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "sessions_parent_session_id_fkey"
            columns: ["parent_session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions_venue_backfill_unmatched: {
        Row: {
          created_at: string
          id: string
          lat: number | null
          lng: number | null
          reason: string
          session_id: string
          venue_address: string | null
          venue_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          reason: string
          session_id: string
          venue_address?: string | null
          venue_name?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          reason?: string
          session_id?: string
          venue_address?: string | null
          venue_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_venue_backfill_unmatched_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      share_referral_joins: {
        Row: {
          created_at: string
          id: string
          joined_user_id: string
          session_id: string
          share_id: string
          sharer_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          joined_user_id: string
          session_id: string
          share_id: string
          sharer_user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          joined_user_id?: string
          session_id?: string
          share_id?: string
          sharer_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "share_referral_joins_share_id_fkey"
            columns: ["share_id"]
            isOneToOne: false
            referencedRelation: "player_shares"
            referencedColumns: ["id"]
          },
        ]
      }
      shipping_rates: {
        Row: {
          created_at: string
          currency: string
          free_above_cents: number | null
          id: string
          label: string | null
          rate_cents: number
          region: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          free_above_cents?: number | null
          id?: string
          label?: string | null
          rate_cents?: number
          region: string
        }
        Update: {
          created_at?: string
          currency?: string
          free_above_cents?: number | null
          id?: string
          label?: string | null
          rate_cents?: number
          region?: string
        }
        Relationships: []
      }
      signed_action_consumptions: {
        Row: {
          allowed_action: string
          completed_at: string | null
          consumed_at: string
          failure_code: string | null
          failure_detail: string | null
          nonce: string
          outcome: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed_action: string
          completed_at?: string | null
          consumed_at?: string
          failure_code?: string | null
          failure_detail?: string | null
          nonce: string
          outcome?: string
          session_id: string
          user_id: string
        }
        Update: {
          allowed_action?: string
          completed_at?: string | null
          consumed_at?: string
          failure_code?: string | null
          failure_detail?: string | null
          nonce?: string
          outcome?: string
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      splash_config: {
        Row: {
          background_color: string
          enabled: boolean
          id: boolean
          show_once_per_session: boolean
          tagline: string
          updated_at: string
          welcome_message: string
        }
        ComputedFields: never
        Insert: {
          background_color?: string
          enabled?: boolean
          id?: boolean
          show_once_per_session?: boolean
          tagline?: string
          updated_at?: string
          welcome_message?: string
        }
        Update: {
          background_color?: string
          enabled?: boolean
          id?: boolean
          show_once_per_session?: boolean
          tagline?: string
          updated_at?: string
          welcome_message?: string
        }
        Relationships: []
      }
      sponsors: {
        Row: {
          active: boolean
          banner_url: string | null
          created_at: string
          description: string | null
          featured: boolean
          glow_color: string | null
          homepage_visible: boolean
          id: string
          logo_url: string | null
          name: string
          play_page_order: number
          show_on_play_page: boolean
          sort_order: number
          tagline: string | null
          tier: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          banner_url?: string | null
          created_at?: string
          description?: string | null
          featured?: boolean
          glow_color?: string | null
          homepage_visible?: boolean
          id?: string
          logo_url?: string | null
          name: string
          play_page_order?: number
          show_on_play_page?: boolean
          sort_order?: number
          tagline?: string | null
          tier?: string | null
          website?: string | null
        }
        Update: {
          active?: boolean
          banner_url?: string | null
          created_at?: string
          description?: string | null
          featured?: boolean
          glow_color?: string | null
          homepage_visible?: boolean
          id?: string
          logo_url?: string | null
          name?: string
          play_page_order?: number
          show_on_play_page?: boolean
          sort_order?: number
          tagline?: string | null
          tier?: string | null
          website?: string | null
        }
        Relationships: []
      }
      sports: {
        Row: {
          created_at: string
          icon: string | null
          id: string
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          icon?: string | null
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          icon?: string | null
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      storage_cleanup_audit: {
        Row: {
          bucket: string
          candidate_at: string
          delete_error: string | null
          deleted_at: string | null
          id: string
          path: string
          purge_after: string
          reason: string
          source_table: string | null
        }
        ComputedFields: never
        Insert: {
          bucket: string
          candidate_at?: string
          delete_error?: string | null
          deleted_at?: string | null
          id?: string
          path: string
          purge_after?: string
          reason: string
          source_table?: string | null
        }
        Update: {
          bucket?: string
          candidate_at?: string
          delete_error?: string | null
          deleted_at?: string | null
          id?: string
          path?: string
          purge_after?: string
          reason?: string
          source_table?: string | null
        }
        Relationships: []
      }
      store_audit_log: {
        Row: {
          action: string
          actor: string | null
          after: Json | null
          aggregate_id: string | null
          aggregate_kind: string | null
          aggregate_revision: number | null
          before: Json | null
          created_at: string
          entity: string
          entity_id: string | null
          event_payload: Json | null
          event_type: string | null
          id: string
          idempotency_key: string | null
          occurred_at: string | null
          omni_product_request: Json | null
          schema_version: number | null
          transaction_identity: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          after?: Json | null
          aggregate_id?: string | null
          aggregate_kind?: string | null
          aggregate_revision?: number | null
          before?: Json | null
          created_at?: string
          entity: string
          entity_id?: string | null
          event_payload?: Json | null
          event_type?: string | null
          id?: string
          idempotency_key?: string | null
          occurred_at?: string | null
          omni_product_request?: Json | null
          schema_version?: number | null
          transaction_identity?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          after?: Json | null
          aggregate_id?: string | null
          aggregate_kind?: string | null
          aggregate_revision?: number | null
          before?: Json | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          event_payload?: Json | null
          event_type?: string | null
          id?: string
          idempotency_key?: string | null
          occurred_at?: string | null
          omni_product_request?: Json | null
          schema_version?: number | null
          transaction_identity?: string | null
        }
        Relationships: []
      }
      store_banner_events: {
        Row: {
          banner_id: string
          created_at: string
          event: string
          id: string
          session_key: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          banner_id: string
          created_at?: string
          event: string
          id?: string
          session_key?: string | null
          user_id?: string | null
        }
        Update: {
          banner_id?: string
          created_at?: string
          event?: string
          id?: string
          session_key?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_banner_events_banner_id_fkey"
            columns: ["banner_id"]
            isOneToOne: false
            referencedRelation: "store_promo_banners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_banner_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      store_best_sellers: {
        Row: {
          product_id: string
          rank: number
          sales_qty: number
          updated_at: string
          window_days: number
        }
        ComputedFields: never
        Insert: {
          product_id: string
          rank?: number
          sales_qty?: number
          updated_at?: string
          window_days?: number
        }
        Update: {
          product_id?: string
          rank?: number
          sales_qty?: number
          updated_at?: string
          window_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "store_best_sellers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_best_sellers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_best_sellers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_checkout_creation_receipts: {
        Row: {
          actor_id: string | null
          checkout_evidence_hash: string
          committed_currency: string
          committed_payment_mode: string
          committed_total_cents: number
          created_at: string
          guest_secret_hash: string | null
          order_id: string
          original_guest_expires_at: string | null
          original_guest_token_hash: string | null
          quote_hash: string
          request_hash: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          checkout_evidence_hash: string
          committed_currency: string
          committed_payment_mode: string
          committed_total_cents: number
          created_at?: string
          guest_secret_hash?: string | null
          order_id: string
          original_guest_expires_at?: string | null
          original_guest_token_hash?: string | null
          quote_hash: string
          request_hash: string
          request_id: string
        }
        Update: {
          actor_id?: string | null
          checkout_evidence_hash?: string
          committed_currency?: string
          committed_payment_mode?: string
          committed_total_cents?: number
          created_at?: string
          guest_secret_hash?: string | null
          order_id?: string
          original_guest_expires_at?: string | null
          original_guest_token_hash?: string | null
          quote_hash?: string
          request_hash?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_checkout_creation_receipts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_checkout_creation_receipts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_checkout_creation_receipts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      store_checkout_live_rebindings_v1: {
        Row: {
          order_id: string
          switched_at: string
        }
        ComputedFields: never
        Insert: {
          order_id: string
          switched_at?: string
        }
        Update: {
          order_id?: string
          switched_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_checkout_live_rebindings_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_checkout_live_rebindings_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_checkout_live_rebindings_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      store_checkout_resume_requests_v1: {
        Row: {
          body_text: string
          expires_at: string
          order_id: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          body_text: string
          expires_at: string
          order_id: string
          request_id: string
        }
        Update: {
          body_text?: string
          expires_at?: string
          order_id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_checkout_resume_requests_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_checkout_resume_requests_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_checkout_resume_requests_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_checkout_resume_requests_v1_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "store_checkout_creation_receipts"
            referencedColumns: ["request_id"]
          },
        ]
      }
      store_checkout_upload_bindings_v1: {
        Row: {
          created_at: string
          order_id: string
          path: string
          payment_mode: string
          payment_revision: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          order_id: string
          path: string
          payment_mode: string
          payment_revision: number
        }
        Update: {
          created_at?: string
          order_id?: string
          path?: string
          payment_mode?: string
          payment_revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "store_checkout_upload_bindings_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_checkout_upload_bindings_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_checkout_upload_bindings_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      store_collections: {
        Row: {
          created_at: string
          created_by: string | null
          draft_of: string | null
          hero_url: string | null
          id: string
          publish_at: string | null
          slug: string
          sort: number
          status: Database["public"]["Enums"]["store_entity_status"]
          subtitle: string | null
          title: string
          updated_at: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          draft_of?: string | null
          hero_url?: string | null
          id?: string
          publish_at?: string | null
          slug: string
          sort?: number
          status?: Database["public"]["Enums"]["store_entity_status"]
          subtitle?: string | null
          title: string
          updated_at?: string
          version_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          draft_of?: string | null
          hero_url?: string | null
          id?: string
          publish_at?: string | null
          slug?: string
          sort?: number
          status?: Database["public"]["Enums"]["store_entity_status"]
          subtitle?: string | null
          title?: string
          updated_at?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_collections_draft_of_fkey"
            columns: ["draft_of"]
            isOneToOne: false
            referencedRelation: "store_collections"
            referencedColumns: ["id"]
          },
        ]
      }
      store_customer_change_hints_v1: {
        Row: {
          revision: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          revision?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          revision?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_customer_change_hints_v1_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      store_deployment: {
        Row: {
          active_version_id: string | null
          id: boolean
          updated_at: string
          updated_by: string | null
          whatsapp_order_number: string | null
        }
        ComputedFields: never
        Insert: {
          active_version_id?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          whatsapp_order_number?: string | null
        }
        Update: {
          active_version_id?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          whatsapp_order_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_deployment_active_version_id_fkey"
            columns: ["active_version_id"]
            isOneToOne: false
            referencedRelation: "store_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      store_download_tickets: {
        Row: {
          asset_version: number | null
          created_at: string
          delivery_commit_id: string | null
          entitlement_id: string
          expires_at: string
          id: string
          issued_user_id: string | null
          quota_deferred: boolean
          redeemed_at: string | null
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          asset_version?: number | null
          created_at?: string
          delivery_commit_id?: string | null
          entitlement_id: string
          expires_at: string
          id?: string
          issued_user_id?: string | null
          quota_deferred?: boolean
          redeemed_at?: string | null
          storage_path: string
        }
        Update: {
          asset_version?: number | null
          created_at?: string
          delivery_commit_id?: string | null
          entitlement_id?: string
          expires_at?: string
          id?: string
          issued_user_id?: string | null
          quota_deferred?: boolean
          redeemed_at?: string | null
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_download_tickets_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "product_entitlements"
            referencedColumns: ["id"]
          },
        ]
      }
      store_duitnow_qr_history: {
        Row: {
          account_name: string | null
          activated_at: string | null
          created_at: string
          deactivated_at: string | null
          id: string
          image_path: string
          merchant_name: string | null
          uploaded_by: string | null
          verify_result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          account_name?: string | null
          activated_at?: string | null
          created_at?: string
          deactivated_at?: string | null
          id?: string
          image_path: string
          merchant_name?: string | null
          uploaded_by?: string | null
          verify_result?: NonNullable<Json>
        }
        Update: {
          account_name?: string | null
          activated_at?: string | null
          created_at?: string
          deactivated_at?: string | null
          id?: string
          image_path?: string
          merchant_name?: string | null
          uploaded_by?: string | null
          verify_result?: NonNullable<Json>
        }
        Relationships: []
      }
      store_events: {
        Row: {
          amount_cents: number | null
          created_at: string
          currency: string | null
          event: string
          event_id: string
          id: string
          mode: string
          order_id: string | null
          user_id: string | null
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number | null
          created_at?: string
          currency?: string | null
          event: string
          event_id?: string
          id?: string
          mode?: string
          order_id?: string | null
          user_id?: string | null
          version_id?: string | null
        }
        Update: {
          amount_cents?: number | null
          created_at?: string
          currency?: string | null
          event?: string
          event_id?: string
          id?: string
          mode?: string
          order_id?: string | null
          user_id?: string | null
          version_id?: string | null
        }
        Relationships: []
      }
      store_gwp_claims: {
        Row: {
          created_at: string
          gift_variant_id: string
          offer_id: string
          order_id: string
          quantity: number
          state: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          gift_variant_id: string
          offer_id: string
          order_id: string
          quantity: number
          state?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          gift_variant_id?: string
          offer_id?: string
          order_id?: string
          quantity?: number
          state?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_gwp_claims_gift_variant_id_fkey"
            columns: ["gift_variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_gwp_claims_gift_variant_id_fkey"
            columns: ["gift_variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_gwp_claims_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "store_gwp_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_gwp_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_gwp_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_gwp_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      store_gwp_offers: {
        Row: {
          active: boolean
          barakah_amount_cents: number | null
          campaign_limit: number | null
          copy_progress: string | null
          copy_unlocked: string | null
          created_at: string
          created_by: string | null
          currency: string
          ends_at: string | null
          gift_product_id: string | null
          gift_quantity: number
          gift_variant_id: string | null
          gift_variant_rotation: string[]
          id: string
          membership_tiers: string[]
          min_quantity: number
          per_customer_limit: number | null
          reward_type: string
          selection_mode: string
          starts_at: string | null
          threshold_cents: number
          title: string
          trigger_collection_ids: string[]
          trigger_product_ids: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          barakah_amount_cents?: number | null
          campaign_limit?: number | null
          copy_progress?: string | null
          copy_unlocked?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          ends_at?: string | null
          gift_product_id?: string | null
          gift_quantity?: number
          gift_variant_id?: string | null
          gift_variant_rotation?: string[]
          id?: string
          membership_tiers?: string[]
          min_quantity?: number
          per_customer_limit?: number | null
          reward_type: string
          selection_mode?: string
          starts_at?: string | null
          threshold_cents: number
          title?: string
          trigger_collection_ids?: string[]
          trigger_product_ids?: string[]
          updated_at?: string
        }
        Update: {
          active?: boolean
          barakah_amount_cents?: number | null
          campaign_limit?: number | null
          copy_progress?: string | null
          copy_unlocked?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          ends_at?: string | null
          gift_product_id?: string | null
          gift_quantity?: number
          gift_variant_id?: string | null
          gift_variant_rotation?: string[]
          id?: string
          membership_tiers?: string[]
          min_quantity?: number
          per_customer_limit?: number | null
          reward_type?: string
          selection_mode?: string
          starts_at?: string | null
          threshold_cents?: number
          title?: string
          trigger_collection_ids?: string[]
          trigger_product_ids?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_gwp_offers_gift_product_id_fkey"
            columns: ["gift_product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_gwp_offers_gift_product_id_fkey"
            columns: ["gift_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_gwp_offers_gift_product_id_fkey"
            columns: ["gift_product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_gwp_offers_gift_variant_id_fkey"
            columns: ["gift_variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_gwp_offers_gift_variant_id_fkey"
            columns: ["gift_variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      store_homepage_sections: {
        Row: {
          created_at: string
          created_by: string | null
          draft_of: string | null
          id: string
          kind: Database["public"]["Enums"]["store_section_kind"]
          payload: NonNullable<Json>
          publish_at: string | null
          sort: number
          status: Database["public"]["Enums"]["store_entity_status"]
          title: string | null
          updated_at: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          draft_of?: string | null
          id?: string
          kind: Database["public"]["Enums"]["store_section_kind"]
          payload?: NonNullable<Json>
          publish_at?: string | null
          sort?: number
          status?: Database["public"]["Enums"]["store_entity_status"]
          title?: string | null
          updated_at?: string
          version_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          draft_of?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["store_section_kind"]
          payload?: NonNullable<Json>
          publish_at?: string | null
          sort?: number
          status?: Database["public"]["Enums"]["store_entity_status"]
          title?: string | null
          updated_at?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_homepage_sections_draft_of_fkey"
            columns: ["draft_of"]
            isOneToOne: false
            referencedRelation: "store_homepage_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      store_import_jobs: {
        Row: {
          actor_id: string
          attempt_count: number
          attempts: NonNullable<Json>
          created_at: string
          draft_authorized: boolean
          draft_id: string | null
          extractor: string | null
          last_error_code: string | null
          last_error_stage: string | null
          last_error_summary: string | null
          max_attempts: number
          next_retry_at: string | null
          request_id: string
          source_fingerprint: string
          source_host: string | null
          source_kind: string
          source_provider: string
          source_url: string | null
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          attempt_count?: number
          attempts?: NonNullable<Json>
          created_at?: string
          draft_authorized?: boolean
          draft_id?: string | null
          extractor?: string | null
          last_error_code?: string | null
          last_error_stage?: string | null
          last_error_summary?: string | null
          max_attempts?: number
          next_retry_at?: string | null
          request_id: string
          source_fingerprint: string
          source_host?: string | null
          source_kind: string
          source_provider?: string
          source_url?: string | null
          state?: string
          updated_at?: string
        }
        Update: {
          actor_id?: string
          attempt_count?: number
          attempts?: NonNullable<Json>
          created_at?: string
          draft_authorized?: boolean
          draft_id?: string | null
          extractor?: string | null
          last_error_code?: string | null
          last_error_stage?: string | null
          last_error_summary?: string | null
          max_attempts?: number
          next_retry_at?: string | null
          request_id?: string
          source_fingerprint?: string
          source_host?: string | null
          source_kind?: string
          source_provider?: string
          source_url?: string | null
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_import_jobs_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_import_jobs_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_import_jobs_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_manual_mode_parity_v1: {
        Row: {
          enabled: boolean
          id: number
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id: number
        }
        Update: {
          enabled?: boolean
          id?: number
        }
        Relationships: []
      }
      store_manual_payment_evidence_v1: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          mode: string
          order_id: string
          payment_id: string
          provider_ref: string
          quote_hash: string
          rail: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          mode: string
          order_id: string
          payment_id: string
          provider_ref: string
          quote_hash: string
          rail: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          mode?: string
          order_id?: string
          payment_id?: string
          provider_ref?: string
          quote_hash?: string
          rail?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_manual_payment_evidence_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_manual_payment_evidence_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_manual_payment_evidence_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_manual_payment_evidence_v1_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      store_media_assets: {
        Row: {
          actor: string
          alt: string
          archived: boolean
          bytes: number
          created_at: string
          focal_x: number
          focal_y: number
          folder: string
          id: string
          mime: string
          name: string
          path: string
          sha256: string
          version: number
        }
        ComputedFields: never
        Insert: {
          actor: string
          alt?: string
          archived?: boolean
          bytes: number
          created_at?: string
          focal_x?: number
          focal_y?: number
          folder?: string
          id?: string
          mime: string
          name: string
          path: string
          sha256: string
          version?: number
        }
        Update: {
          actor?: string
          alt?: string
          archived?: boolean
          bytes?: number
          created_at?: string
          focal_x?: number
          focal_y?: number
          folder?: string
          id?: string
          mime?: string
          name?: string
          path?: string
          sha256?: string
          version?: number
        }
        Relationships: []
      }
      store_media_reference_backfill_receipts: {
        Row: {
          actor: string
          batch_limit: number
          created_at: string
          request_id: string
          result: NonNullable<Json>
          source: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          batch_limit: number
          created_at?: string
          request_id: string
          result: NonNullable<Json>
          source: string
        }
        Update: {
          actor?: string
          batch_limit?: number
          created_at?: string
          request_id?: string
          result?: NonNullable<Json>
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_media_reference_backfill_receipts_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "store_media_reference_sources"
            referencedColumns: ["source"]
          },
        ]
      }
      store_media_reference_gaps: {
        Row: {
          field: string
          reason: string
          record_id: string
          record_revision: number
          source: string
        }
        ComputedFields: never
        Insert: {
          field: string
          reason: string
          record_id: string
          record_revision: number
          source: string
        }
        Update: {
          field?: string
          reason?: string
          record_id?: string
          record_revision?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_media_reference_gaps_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "store_media_reference_sources"
            referencedColumns: ["source"]
          },
        ]
      }
      store_media_reference_sources: {
        Row: {
          backfilled: boolean
          cursor_id: string | null
          cursor_revision: number
          fields: string[]
          id_column: string
          revision_column: string | null
          scanned: number
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          backfilled?: boolean
          cursor_id?: string | null
          cursor_revision?: number
          fields: string[]
          id_column: string
          revision_column?: string | null
          scanned?: number
          source: string
          updated_at?: string
        }
        Update: {
          backfilled?: boolean
          cursor_id?: string | null
          cursor_revision?: number
          fields?: string[]
          id_column?: string
          revision_column?: string | null
          scanned?: number
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      store_media_references: {
        Row: {
          field: string
          record_id: string
          record_revision: number
          sha256: string
          source: string
        }
        ComputedFields: never
        Insert: {
          field: string
          record_id: string
          record_revision: number
          sha256: string
          source: string
        }
        Update: {
          field?: string
          record_id?: string
          record_revision?: number
          sha256?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_media_references_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "store_media_reference_sources"
            referencedColumns: ["source"]
          },
        ]
      }
      store_media_uploads: {
        Row: {
          actor: string
          asset_id: string | null
          attempts: number
          bytes: number
          created_at: string
          expected_sha256: string | null
          expires_at: string
          failure: string | null
          folder: string
          id: string
          lease: string | null
          lease_until: string | null
          mime: string
          name: string
          origin_kind: string
          origin_source_id: string | null
          origin_source_sha: string | null
          origin_transform: Json | null
          origin_url: string | null
          output_height: number | null
          output_width: number | null
          state: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          asset_id?: string | null
          attempts?: number
          bytes: number
          created_at?: string
          expected_sha256?: string | null
          expires_at?: string
          failure?: string | null
          folder: string
          id: string
          lease?: string | null
          lease_until?: string | null
          mime: string
          name: string
          origin_kind?: string
          origin_source_id?: string | null
          origin_source_sha?: string | null
          origin_transform?: Json | null
          origin_url?: string | null
          output_height?: number | null
          output_width?: number | null
          state?: string
        }
        Update: {
          actor?: string
          asset_id?: string | null
          attempts?: number
          bytes?: number
          created_at?: string
          expected_sha256?: string | null
          expires_at?: string
          failure?: string | null
          folder?: string
          id?: string
          lease?: string | null
          lease_until?: string | null
          mime?: string
          name?: string
          origin_kind?: string
          origin_source_id?: string | null
          origin_source_sha?: string | null
          origin_transform?: Json | null
          origin_url?: string | null
          output_height?: number | null
          output_width?: number | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_media_uploads_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "store_media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_media_uploads_origin_source_id_fkey"
            columns: ["origin_source_id"]
            isOneToOne: false
            referencedRelation: "store_media_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      store_offer_evaluations: {
        Row: {
          applied_tiers: NonNullable<Json>
          barakah_cents: number
          cart_id: string | null
          context: NonNullable<Json>
          created_at: string
          gwp_gift_variant_id: string | null
          gwp_offer_id: string | null
          gwp_reached: boolean
          id: string
          idempotency_key: string | null
          order_id: string | null
          source: string
          subtotal_cents: number
          user_id: string | null
          volume_discount_cents: number
        }
        ComputedFields: never
        Insert: {
          applied_tiers?: NonNullable<Json>
          barakah_cents?: number
          cart_id?: string | null
          context?: NonNullable<Json>
          created_at?: string
          gwp_gift_variant_id?: string | null
          gwp_offer_id?: string | null
          gwp_reached?: boolean
          id?: string
          idempotency_key?: string | null
          order_id?: string | null
          source: string
          subtotal_cents?: number
          user_id?: string | null
          volume_discount_cents?: number
        }
        Update: {
          applied_tiers?: NonNullable<Json>
          barakah_cents?: number
          cart_id?: string | null
          context?: NonNullable<Json>
          created_at?: string
          gwp_gift_variant_id?: string | null
          gwp_offer_id?: string | null
          gwp_reached?: boolean
          id?: string
          idempotency_key?: string | null
          order_id?: string | null
          source?: string
          subtotal_cents?: number
          user_id?: string | null
          volume_discount_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "store_offer_evaluations_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_offer_evaluations_gwp_gift_variant_id_fkey"
            columns: ["gwp_gift_variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_offer_evaluations_gwp_gift_variant_id_fkey"
            columns: ["gwp_gift_variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_offer_evaluations_gwp_offer_id_fkey"
            columns: ["gwp_offer_id"]
            isOneToOne: false
            referencedRelation: "store_gwp_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_offer_evaluations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_offer_evaluations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_offer_evaluations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_offer_evaluations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      store_order_shipping_assignments_v1: {
        Row: {
          actor: string
          created_at: string
          id: string
          order_id: string
          previous_id: string | null
          rate_id: string | null
          rate_label: string | null
          rate_region: string | null
          revision: number
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          id: string
          order_id: string
          previous_id?: string | null
          rate_id?: string | null
          rate_label?: string | null
          rate_region?: string | null
          revision: number
        }
        Update: {
          actor?: string
          created_at?: string
          id?: string
          order_id?: string
          previous_id?: string | null
          rate_id?: string | null
          rate_label?: string | null
          rate_region?: string | null
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "store_order_shipping_assignments_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_order_shipping_assignments_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_order_shipping_assignments_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      store_paid_delivery_jobs: {
        Row: {
          attempts: number
          created_at: string
          id: string
          kind: string
          last_error: string | null
          lease_id: string | null
          lease_until: string | null
          next_attempt_at: string
          order_id: string
          recipient_user_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          kind: string
          last_error?: string | null
          lease_id?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          order_id: string
          recipient_user_id?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          kind?: string
          last_error?: string | null
          lease_id?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          order_id?: string
          recipient_user_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_paid_delivery_jobs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_paid_delivery_jobs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_paid_delivery_jobs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      store_payment_attempts: {
        Row: {
          attempt_token: string
          created_at: string
          mode: string
          order_id: string
          payment_id: string | null
          provider_ref: string | null
          quote_hash: string
          state: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_token?: string
          created_at?: string
          mode: string
          order_id: string
          payment_id?: string | null
          provider_ref?: string | null
          quote_hash: string
          state?: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          attempt_token?: string
          created_at?: string
          mode?: string
          order_id?: string
          payment_id?: string | null
          provider_ref?: string | null
          quote_hash?: string
          state?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_payment_attempts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_payment_attempts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_payment_attempts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_payment_attempts_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      store_payment_instrument_evidence_v1: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          method_code: string
          order_id: string
          payment_id: string
          payment_mode: string
          provider_charge_id: string
          provider_reference: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          currency: string
          id?: string
          method_code: string
          order_id: string
          payment_id: string
          payment_mode: string
          provider_charge_id: string
          provider_reference: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          method_code?: string
          order_id?: string
          payment_id?: string
          payment_mode?: string
          provider_charge_id?: string
          provider_reference?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_payment_instrument_evidence_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_payment_instrument_evidence_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_payment_instrument_evidence_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_payment_instrument_evidence_v1_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      store_payment_reminders: {
        Row: {
          claimed_at: string
          order_id: string
          settled_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          order_id: string
          settled_at?: string | null
          status?: string
        }
        Update: {
          claimed_at?: string
          order_id?: string
          settled_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_payment_reminders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_payment_reminders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_payment_reminders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      store_product_input_drafts: {
        Row: {
          draft: NonNullable<Json>
          product_id: string
          revision: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          draft: NonNullable<Json>
          product_id: string
          revision: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          draft?: NonNullable<Json>
          product_id?: string
          revision?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_product_input_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_input_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_input_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_product_media_slot_receipts: {
        Row: {
          actor: string
          created_at: string
          product_id: string
          request: NonNullable<Json>
          request_id: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          product_id: string
          request: NonNullable<Json>
          request_id: string
          result: NonNullable<Json>
        }
        Update: {
          actor?: string
          created_at?: string
          product_id?: string
          request?: NonNullable<Json>
          request_id?: string
          result?: NonNullable<Json>
        }
        Relationships: []
      }
      store_product_media_slots: {
        Row: {
          alt_text: string | null
          asset_id: string | null
          asset_path: string | null
          created_at: string
          gallery_image_id: string | null
          id: string
          media_url: string | null
          package_id: string | null
          position: number
          product_id: string
          slot_key: string
          updated_at: string
          variant_id: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          asset_id?: string | null
          asset_path?: string | null
          created_at?: string
          gallery_image_id?: string | null
          id?: string
          media_url?: string | null
          package_id?: string | null
          position?: number
          product_id: string
          slot_key: string
          updated_at?: string
          variant_id?: string | null
          version?: number
        }
        Update: {
          alt_text?: string | null
          asset_id?: string | null
          asset_path?: string | null
          created_at?: string
          gallery_image_id?: string | null
          id?: string
          media_url?: string | null
          package_id?: string | null
          position?: number
          product_id?: string
          slot_key?: string
          updated_at?: string
          variant_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "store_product_media_slots_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "store_media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_gallery_image_id_fkey"
            columns: ["gallery_image_id"]
            isOneToOne: false
            referencedRelation: "product_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_gallery_image_id_fkey"
            columns: ["gallery_image_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "product_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      store_promo_banners: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          dismissible: boolean
          ends_at: string
          headline: string
          id: string
          link_label: string | null
          link_url: string | null
          starts_at: string
          subtext: string | null
          updated_at: string
          variant: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          dismissible?: boolean
          ends_at: string
          headline: string
          id?: string
          link_label?: string | null
          link_url?: string | null
          starts_at: string
          subtext?: string | null
          updated_at?: string
          variant?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          dismissible?: boolean
          ends_at?: string
          headline?: string
          id?: string
          link_label?: string | null
          link_url?: string | null
          starts_at?: string
          subtext?: string | null
          updated_at?: string
          variant?: string
        }
        Relationships: []
      }
      store_review_change_hints_v1: {
        Row: {
          product_id: string
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          product_id: string
          revision?: number
          updated_at?: string
        }
        Update: {
          product_id?: string
          revision?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_review_change_hints_v1_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_review_change_hints_v1_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_review_change_hints_v1_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_sandbox_release_v1: {
        Row: {
          enabled: boolean
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id: number
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      store_sandbox_simulations_v1: {
        Row: {
          created_at: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          order_id: string
        }
        Update: {
          created_at?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_sandbox_simulations_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_sandbox_simulations_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_sandbox_simulations_v1_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
        ]
      }
      store_settings: {
        Row: {
          delivery_window_text: Json | null
          id: boolean
          meta_pixel_id: string | null
          min_badge_paid_units: number
          returns_policy_text: Json | null
          tiktok_pixel_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          delivery_window_text?: Json | null
          id?: boolean
          meta_pixel_id?: string | null
          min_badge_paid_units?: number
          returns_policy_text?: Json | null
          tiktok_pixel_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          delivery_window_text?: Json | null
          id?: boolean
          meta_pixel_id?: string | null
          min_badge_paid_units?: number
          returns_policy_text?: Json | null
          tiktok_pixel_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      store_stock_location_operations: {
        Row: {
          actor_id: string
          after_snapshot: NonNullable<Json>
          before_snapshot: Json | null
          location_id: string
          operation_key: string
          receipt_id: string
          recorded_at: string
          request: NonNullable<Json>
          store_stock_location_receipt_valid_v1: boolean | null
        }
        ComputedFields: "store_stock_location_receipt_valid_v1"
        Insert: {
          actor_id: string
          after_snapshot: NonNullable<Json>
          before_snapshot?: Json | null
          location_id: string
          operation_key: string
          receipt_id?: string
          recorded_at: string
          request: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          after_snapshot?: NonNullable<Json>
          before_snapshot?: Json | null
          location_id?: string
          operation_key?: string
          receipt_id?: string
          recorded_at?: string
          request?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "store_stock_location_operations_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "store_stock_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      store_stock_locations: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
          version: number
          store_stock_location_row_v1: Json | null
        }
        ComputedFields: "store_stock_location_row_v1"
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
          version?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      store_versions: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          label: string
          notes: string | null
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          label: string
          notes?: string | null
          snapshot?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string
          notes?: string | null
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      store_visual_page_receipts: {
        Row: {
          actor: string
          created_at: string
          page_id: string
          request: NonNullable<Json>
          request_id: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          page_id: string
          request: NonNullable<Json>
          request_id: string
          result: NonNullable<Json>
        }
        Update: {
          actor?: string
          created_at?: string
          page_id?: string
          request?: NonNullable<Json>
          request_id?: string
          result?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "store_visual_page_receipts_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "store_visual_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      store_visual_page_revisions: {
        Row: {
          actor: string
          created_at: string
          document: NonNullable<Json>
          page_id: string
          revision: number
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          document: NonNullable<Json>
          page_id: string
          revision: number
        }
        Update: {
          actor?: string
          created_at?: string
          document?: NonNullable<Json>
          page_id?: string
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "store_visual_page_revisions_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "store_visual_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      store_visual_pages: {
        Row: {
          archived: boolean
          draft_revision: number
          id: string
          kind: string
          publish_at: string | null
          published_revision: number | null
          scheduled_revision: number | null
          slug: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          draft_revision: number
          id: string
          kind: string
          publish_at?: string | null
          published_revision?: number | null
          scheduled_revision?: number | null
          slug: string
          updated_at?: string
          version: number
        }
        Update: {
          archived?: boolean
          draft_revision?: number
          id?: string
          kind?: string
          publish_at?: string | null
          published_revision?: number | null
          scheduled_revision?: number | null
          slug?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "visual_draft_revision_fk"
            columns: ["id", "draft_revision"]
            isOneToOne: false
            referencedRelation: "store_visual_page_revisions"
            referencedColumns: ["page_id", "revision"]
          },
          {
            foreignKeyName: "visual_published_revision_fk"
            columns: ["id", "published_revision"]
            isOneToOne: false
            referencedRelation: "store_visual_page_revisions"
            referencedColumns: ["page_id", "revision"]
          },
          {
            foreignKeyName: "visual_scheduled_revision_fk"
            columns: ["id", "scheduled_revision"]
            isOneToOne: false
            referencedRelation: "store_visual_page_revisions"
            referencedColumns: ["page_id", "revision"]
          },
        ]
      }
      store_volume_tiers: {
        Row: {
          active: boolean
          created_at: string
          discount_pct: number
          id: string
          min_qty: number
          product_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          discount_pct: number
          id?: string
          min_qty: number
          product_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          discount_pct?: number
          id?: string
          min_qty?: number
          product_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_volume_tiers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_volume_tiers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_volume_tiers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      support_delivery_jobs: {
        Row: {
          accepted_token_ids: string[]
          attempts: number
          channel: string
          created_at: string
          history_id: string
          id: string
          last_error: string | null
          lease_id: string | null
          lease_until: string | null
          message_id: string
          next_attempt_at: string
          notification_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_token_ids?: string[]
          attempts?: number
          channel: string
          created_at?: string
          history_id: string
          id?: string
          last_error?: string | null
          lease_id?: string | null
          lease_until?: string | null
          message_id: string
          next_attempt_at?: string
          notification_id: string
          status?: string
          user_id: string
        }
        Update: {
          accepted_token_ids?: string[]
          attempts?: number
          channel?: string
          created_at?: string
          history_id?: string
          id?: string
          last_error?: string | null
          lease_id?: string | null
          lease_until?: string | null
          message_id?: string
          next_attempt_at?: string
          notification_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_delivery_jobs_history_id_fkey"
            columns: ["history_id"]
            isOneToOne: false
            referencedRelation: "notification_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_delivery_jobs_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "support_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_delivery_jobs_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          sender_id: string
          sender_role: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          sender_id: string
          sender_role: string
          thread_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          sender_id?: string
          sender_role?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "support_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      support_threads: {
        Row: {
          admin_typing_at: string | null
          admin_unread_count: number
          created_at: string
          id: string
          is_pinned: boolean
          last_message_at: string
          resolved_at: string | null
          status: string
          subject: string | null
          updated_at: string
          user_id: string
          user_typing_at: string | null
          user_unread_count: number
        }
        ComputedFields: never
        Insert: {
          admin_typing_at?: string | null
          admin_unread_count?: number
          created_at?: string
          id?: string
          is_pinned?: boolean
          last_message_at?: string
          resolved_at?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
          user_id: string
          user_typing_at?: string | null
          user_unread_count?: number
        }
        Update: {
          admin_typing_at?: string | null
          admin_unread_count?: number
          created_at?: string
          id?: string
          is_pinned?: boolean
          last_message_at?: string
          resolved_at?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
          user_id?: string
          user_typing_at?: string | null
          user_unread_count?: number
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      tournament_celebrations: {
        Row: {
          fired_at: string
          tournament_id: string
          winner_user_id: string
        }
        ComputedFields: never
        Insert: {
          fired_at?: string
          tournament_id: string
          winner_user_id: string
        }
        Update: {
          fired_at?: string
          tournament_id?: string
          winner_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_celebrations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: true
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_matches: {
        Row: {
          away_club: string | null
          away_score: number | null
          away_team_id: string | null
          bracket_slot: number | null
          completed_at: string | null
          created_at: string
          dispute_note: string | null
          dispute_status: string
          disputed_at: string | null
          disputed_by: string | null
          home_club: string | null
          home_score: number | null
          home_team_id: string | null
          id: string
          mvp_user_id: string | null
          next_match_id: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          round: number
          scheduled_at: string | null
          session_id: string | null
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          away_club?: string | null
          away_score?: number | null
          away_team_id?: string | null
          bracket_slot?: number | null
          completed_at?: string | null
          created_at?: string
          dispute_note?: string | null
          dispute_status?: string
          disputed_at?: string | null
          disputed_by?: string | null
          home_club?: string | null
          home_score?: number | null
          home_team_id?: string | null
          id?: string
          mvp_user_id?: string | null
          next_match_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          round?: number
          scheduled_at?: string | null
          session_id?: string | null
          tournament_id: string
        }
        Update: {
          away_club?: string | null
          away_score?: number | null
          away_team_id?: string | null
          bracket_slot?: number | null
          completed_at?: string | null
          created_at?: string
          dispute_note?: string | null
          dispute_status?: string
          disputed_at?: string | null
          disputed_by?: string | null
          home_club?: string | null
          home_score?: number | null
          home_team_id?: string | null
          id?: string
          mvp_user_id?: string | null
          next_match_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          round?: number
          scheduled_at?: string | null
          session_id?: string | null
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_matches_away_club_fkey"
            columns: ["away_club"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_disputed_by_fkey"
            columns: ["disputed_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "tournament_matches_home_club_fkey"
            columns: ["home_club"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_next_match_id_fkey"
            columns: ["next_match_id"]
            isOneToOne: false
            referencedRelation: "tournament_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "tournament_matches_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_mvp_votes: {
        Row: {
          candidate_user_id: string
          created_at: string
          id: string
          match_id: string
          voter_id: string
        }
        ComputedFields: never
        Insert: {
          candidate_user_id: string
          created_at?: string
          id?: string
          match_id: string
          voter_id: string
        }
        Update: {
          candidate_user_id?: string
          created_at?: string
          id?: string
          match_id?: string
          voter_id?: string
        }
        Relationships: []
      }
      tournament_registrations: {
        Row: {
          amount_cents: number
          approved_at: string | null
          approved_by: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          commission_cents: number | null
          commission_rate_bps_snapshot: number | null
          created_at: string
          discount_pct: number
          discount_source_tier: string | null
          id: string
          net_to_organizer_cents: number | null
          organizer_user_id: string | null
          payment_method: string | null
          payment_ref: string | null
          refund_of_registration_id: string | null
          status: Database["public"]["Enums"]["tournament_registration_status"]
          team_id: string
          tournament_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          approved_at?: string | null
          approved_by?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          commission_cents?: number | null
          commission_rate_bps_snapshot?: number | null
          created_at?: string
          discount_pct?: number
          discount_source_tier?: string | null
          id?: string
          net_to_organizer_cents?: number | null
          organizer_user_id?: string | null
          payment_method?: string | null
          payment_ref?: string | null
          refund_of_registration_id?: string | null
          status?: Database["public"]["Enums"]["tournament_registration_status"]
          team_id: string
          tournament_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          approved_at?: string | null
          approved_by?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          commission_cents?: number | null
          commission_rate_bps_snapshot?: number | null
          created_at?: string
          discount_pct?: number
          discount_source_tier?: string | null
          id?: string
          net_to_organizer_cents?: number | null
          organizer_user_id?: string | null
          payment_method?: string | null
          payment_ref?: string | null
          refund_of_registration_id?: string | null
          status?: Database["public"]["Enums"]["tournament_registration_status"]
          team_id?: string
          tournament_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_registrations_refund_of_registration_id_fkey"
            columns: ["refund_of_registration_id"]
            isOneToOne: false
            referencedRelation: "tournament_registrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_registrations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_registrations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_teams: {
        Row: {
          captain_id: string
          club_id: string | null
          created_at: string
          id: string
          name: string
          seed: number | null
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          captain_id: string
          club_id?: string | null
          created_at?: string
          id?: string
          name: string
          seed?: number | null
          tournament_id: string
        }
        Update: {
          captain_id?: string
          club_id?: string | null
          created_at?: string
          id?: string
          name?: string
          seed?: number | null
          tournament_id?: string
        }
        Relationships: []
      }
      tournaments: {
        Row: {
          banner_url: string | null
          bracket_size: number | null
          city: string | null
          club_id: string | null
          commission_rate_bps: number | null
          created_at: string
          created_by: string
          description: string | null
          early_bird_pct: number | null
          early_bird_until: string | null
          ends_at: string | null
          featured: boolean
          fee_cents: number | null
          format: Database["public"]["Enums"]["tournament_format"]
          id: string
          is_public: boolean
          league_season_id: string | null
          max_teams: number
          name: string
          organizer_user_id: string | null
          origin_type: string
          registration_closes_at: string | null
          review_note: string | null
          review_status: Database["public"]["Enums"]["competition_review_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          starts_at: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          teams_joined: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          banner_url?: string | null
          bracket_size?: number | null
          city?: string | null
          club_id?: string | null
          commission_rate_bps?: number | null
          created_at?: string
          created_by: string
          description?: string | null
          early_bird_pct?: number | null
          early_bird_until?: string | null
          ends_at?: string | null
          featured?: boolean
          fee_cents?: number | null
          format?: Database["public"]["Enums"]["tournament_format"]
          id?: string
          is_public?: boolean
          league_season_id?: string | null
          max_teams?: number
          name: string
          organizer_user_id?: string | null
          origin_type?: string
          registration_closes_at?: string | null
          review_note?: string | null
          review_status?: Database["public"]["Enums"]["competition_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["tournament_status"]
          teams_joined?: number
          updated_at?: string
        }
        Update: {
          banner_url?: string | null
          bracket_size?: number | null
          city?: string | null
          club_id?: string | null
          commission_rate_bps?: number | null
          created_at?: string
          created_by?: string
          description?: string | null
          early_bird_pct?: number | null
          early_bird_until?: string | null
          ends_at?: string | null
          featured?: boolean
          fee_cents?: number | null
          format?: Database["public"]["Enums"]["tournament_format"]
          id?: string
          is_public?: boolean
          league_season_id?: string | null
          max_teams?: number
          name?: string
          organizer_user_id?: string | null
          origin_type?: string
          registration_closes_at?: string | null
          review_note?: string | null
          review_status?: Database["public"]["Enums"]["competition_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["tournament_status"]
          teams_joined?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournaments_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_league_season_id_fkey"
            columns: ["league_season_id"]
            isOneToOne: false
            referencedRelation: "league_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_organizer_user_id_fkey"
            columns: ["organizer_user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "tournaments_organizer_user_id_fkey"
            columns: ["organizer_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "tournaments_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ucp_agent_carts: {
        Row: {
          client_request_id: string
          created_at: string
          expires_at: string
          id: string
          lines: NonNullable<Json>
          request_hash: string
          revision: number
          shipping_country: string
          status: string
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_request_id: string
          created_at?: string
          expires_at?: string
          id?: string
          lines?: NonNullable<Json>
          request_hash: string
          revision?: number
          shipping_country?: string
          status?: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          client_request_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          lines?: NonNullable<Json>
          request_hash?: string
          revision?: number
          shipping_country?: string
          status?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_achievements: {
        Row: {
          code: string
          pinned: boolean
          unlocked_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          pinned?: boolean
          unlocked_at?: string
          user_id: string
        }
        Update: {
          code?: string
          pinned?: boolean
          unlocked_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_achievements_code_fkey"
            columns: ["code"]
            isOneToOne: false
            referencedRelation: "achievements"
            referencedColumns: ["code"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
          id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
          id?: string
          reason?: string | null
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
          id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_custom_achievements: {
        Row: {
          achieved_at: string
          created_at: string
          description: string | null
          id: string
          kind: string
          stat_value: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          achieved_at?: string
          created_at?: string
          description?: string | null
          id?: string
          kind: string
          stat_value?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          achieved_at?: string
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          stat_value?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_deen_settings: {
        Row: {
          dhikr_count: number
          dhikr_reminder_enabled: boolean
          dhikr_reminder_time: string
          dhikr_target: number
          dua_reminder_enabled: boolean
          dua_reminder_time: string
          dua_swipe_sensitivity: string
          haptic_enabled: boolean
          isha_closing_rule: string
          jakim_zone: string | null
          last_dua_category: string
          last_dua_index: number
          prayer_city: string | null
          prayer_closing_alert_minutes: number
          prayer_country: string | null
          prayer_lat: number | null
          prayer_lng: number | null
          prayer_reminder_enabled: boolean
          prayer_reminder_time: string
          reminders_enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          dhikr_count?: number
          dhikr_reminder_enabled?: boolean
          dhikr_reminder_time?: string
          dhikr_target?: number
          dua_reminder_enabled?: boolean
          dua_reminder_time?: string
          dua_swipe_sensitivity?: string
          haptic_enabled?: boolean
          isha_closing_rule?: string
          jakim_zone?: string | null
          last_dua_category?: string
          last_dua_index?: number
          prayer_city?: string | null
          prayer_closing_alert_minutes?: number
          prayer_country?: string | null
          prayer_lat?: number | null
          prayer_lng?: number | null
          prayer_reminder_enabled?: boolean
          prayer_reminder_time?: string
          reminders_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          dhikr_count?: number
          dhikr_reminder_enabled?: boolean
          dhikr_reminder_time?: string
          dhikr_target?: number
          dua_reminder_enabled?: boolean
          dua_reminder_time?: string
          dua_swipe_sensitivity?: string
          haptic_enabled?: boolean
          isha_closing_rule?: string
          jakim_zone?: string | null
          last_dua_category?: string
          last_dua_index?: number
          prayer_city?: string | null
          prayer_closing_alert_minutes?: number
          prayer_country?: string | null
          prayer_lat?: number | null
          prayer_lng?: number | null
          prayer_reminder_enabled?: boolean
          prayer_reminder_time?: string
          reminders_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_devices: {
        Row: {
          device_hash: string
          first_seen: string
          last_seen: string
          platform: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          device_hash: string
          first_seen?: string
          last_seen?: string
          platform?: string | null
          user_id: string
        }
        Update: {
          device_hash?: string
          first_seen?: string
          last_seen?: string
          platform?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_favorite_venues: {
        Row: {
          created_at: string
          user_id: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
          venue_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_favorite_venues_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      user_follows: {
        Row: {
          created_at: string
          followed_id: string
          follower_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          followed_id: string
          follower_id: string
        }
        Update: {
          created_at?: string
          followed_id?: string
          follower_id?: string
        }
        Relationships: []
      }
      user_pillar_badges: {
        Row: {
          earned_at: string
          pillar: string
          revoked_at: string | null
          snapshot: NonNullable<Json>
          tier: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          earned_at?: string
          pillar: string
          revoked_at?: string | null
          snapshot?: NonNullable<Json>
          tier: string
          user_id: string
        }
        Update: {
          earned_at?: string
          pillar?: string
          revoked_at?: string | null
          snapshot?: NonNullable<Json>
          tier?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_pillar_badges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_presence: {
        Row: {
          last_seen_at: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_sport_prefs: {
        Row: {
          barakah_mode: boolean
          favorite_sport_ids: string[]
          preferred_distance_km: number
          preferred_position: string | null
          preferred_time_bands: string[]
          session_energy: string
          skill_level: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          barakah_mode?: boolean
          favorite_sport_ids?: string[]
          preferred_distance_km?: number
          preferred_position?: string | null
          preferred_time_bands?: string[]
          session_energy?: string
          skill_level?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          barakah_mode?: boolean
          favorite_sport_ids?: string[]
          preferred_distance_km?: number
          preferred_position?: string | null
          preferred_time_bands?: string[]
          session_energy?: string
          skill_level?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_sports: {
        Row: {
          created_at: string
          id: string
          positions: string[] | null
          skill_level: Database["public"]["Enums"]["skill_level"]
          sport_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          positions?: string[] | null
          skill_level?: Database["public"]["Enums"]["skill_level"]
          sport_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          positions?: string[] | null
          skill_level?: Database["public"]["Enums"]["skill_level"]
          sport_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_sports_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
        ]
      }
      user_streaks: {
        Row: {
          current_days: number
          freezes_available: number
          freezes_refilled_month: string | null
          last_active_date: string | null
          last_freeze_used_at: string | null
          longest_days: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          current_days?: number
          freezes_available?: number
          freezes_refilled_month?: string | null
          last_active_date?: string | null
          last_freeze_used_at?: string | null
          longest_days?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          current_days?: number
          freezes_available?: number
          freezes_refilled_month?: string | null
          last_active_date?: string | null
          last_freeze_used_at?: string | null
          longest_days?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_streaks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_suspensions: {
        Row: {
          expires_at: string | null
          id: string
          lifted_at: string | null
          reason: string | null
          suspended_at: string
          suspended_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          id?: string
          lifted_at?: string | null
          reason?: string | null
          suspended_at?: string
          suspended_by?: string | null
          user_id: string
        }
        Update: {
          expires_at?: string | null
          id?: string
          lifted_at?: string | null
          reason?: string | null
          suspended_at?: string
          suspended_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      venue_seeding_runs: {
        Row: {
          country: string | null
          ecosystem: string | null
          error: string | null
          finished_at: string | null
          id: string
          metadata: NonNullable<Json>
          queued_at: string
          report_id: string | null
          sport_slug: string | null
          started_at: string | null
          status: string
          venues_added: number
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          ecosystem?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          queued_at?: string
          report_id?: string | null
          sport_slug?: string | null
          started_at?: string | null
          status?: string
          venues_added?: number
        }
        Update: {
          country?: string | null
          ecosystem?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          queued_at?: string
          report_id?: string | null
          sport_slug?: string | null
          started_at?: string | null
          status?: string
          venues_added?: number
        }
        Relationships: [
          {
            foreignKeyName: "venue_seeding_runs_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "coverage_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_signals: {
        Row: {
          favorites_count: number
          popular_score: number
          sessions_30d: number
          sessions_count: number
          trending_score: number
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          favorites_count?: number
          popular_score?: number
          sessions_30d?: number
          sessions_count?: number
          trending_score?: number
          updated_at?: string
          venue_id: string
        }
        Update: {
          favorites_count?: number
          popular_score?: number
          sessions_30d?: number
          sessions_count?: number
          trending_score?: number
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_signals_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_signals_runs: {
        Row: {
          duration_ms: number | null
          error: string | null
          finished_at: string | null
          id: string
          rows_upserted: number | null
          started_at: string
          status: string
          triggered_by: string
        }
        ComputedFields: never
        Insert: {
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          rows_upserted?: number | null
          started_at?: string
          status?: string
          triggered_by?: string
        }
        Update: {
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          rows_upserted?: number | null
          started_at?: string
          status?: string
          triggered_by?: string
        }
        Relationships: []
      }
      venue_sports: {
        Row: {
          id: string
          sport_id: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          sport_id: string
          venue_id: string
        }
        Update: {
          id?: string
          sport_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_sports_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_sports_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venues: {
        Row: {
          address: string | null
          area_label: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          ecosystem: string | null
          featured: boolean
          id: string
          image_url: string | null
          indoor: boolean
          is_active: boolean
          is_private: boolean
          lat: number | null
          lng: number | null
          maps_link: string | null
          name: string
          neighborhood: string | null
          nickname: string | null
          photo_url: string | null
          popularity_score: number
          precision: string
          region: string | null
          slug: string
          source: Database["public"]["Enums"]["venue_source"]
          state: string | null
          updated_at: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          area_label?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          ecosystem?: string | null
          featured?: boolean
          id?: string
          image_url?: string | null
          indoor?: boolean
          is_active?: boolean
          is_private?: boolean
          lat?: number | null
          lng?: number | null
          maps_link?: string | null
          name: string
          neighborhood?: string | null
          nickname?: string | null
          photo_url?: string | null
          popularity_score?: number
          precision?: string
          region?: string | null
          slug: string
          source?: Database["public"]["Enums"]["venue_source"]
          state?: string | null
          updated_at?: string
          verified?: boolean
        }
        Update: {
          address?: string | null
          area_label?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          ecosystem?: string | null
          featured?: boolean
          id?: string
          image_url?: string | null
          indoor?: boolean
          is_active?: boolean
          is_private?: boolean
          lat?: number | null
          lng?: number | null
          maps_link?: string | null
          name?: string
          neighborhood?: string | null
          nickname?: string | null
          photo_url?: string | null
          popularity_score?: number
          precision?: string
          region?: string | null
          slug?: string
          source?: Database["public"]["Enums"]["venue_source"]
          state?: string | null
          updated_at?: string
          verified?: boolean
        }
        Relationships: []
      }
      verification_events: {
        Row: {
          created_at: string
          id: string
          kind: string
          message: string | null
          metadata: NonNullable<Json>
          payment_id: string | null
          session_id: string | null
          severity: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          message?: string | null
          metadata?: NonNullable<Json>
          payment_id?: string | null
          session_id?: string | null
          severity?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          message?: string | null
          metadata?: NonNullable<Json>
          payment_id?: string | null
          session_id?: string | null
          severity?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "verification_events_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "participant_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          created_at: string
          error: string | null
          event_type: string | null
          http_status: number | null
          id: string
          order_id: string | null
          payload: Json | null
          payment_id: string | null
          provider: string
          signature_valid: boolean | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          event_type?: string | null
          http_status?: number | null
          id?: string
          order_id?: string | null
          payload?: Json | null
          payment_id?: string | null
          provider: string
          signature_valid?: boolean | null
        }
        Update: {
          created_at?: string
          error?: string | null
          event_type?: string | null
          http_status?: number | null
          id?: string
          order_id?: string | null
          payload?: Json | null
          payment_id?: string | null
          provider?: string
          signature_valid?: boolean | null
        }
        Relationships: []
      }
      weekly_milestone_unlocks: {
        Row: {
          id: string
          unlocked_at: string
          user_id: string
          week_start: string
          xp_awarded: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          unlocked_at?: string
          user_id: string
          week_start: string
          xp_awarded?: number
        }
        Update: {
          id?: string
          unlocked_at?: string
          user_id?: string
          week_start?: string
          xp_awarded?: number
        }
        Relationships: []
      }
      weekly_plans: {
        Row: {
          created_at: string
          generation_source: string
          id: string
          plan: NonNullable<Json>
          user_id: string
          week_start: string
          why_text: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          generation_source?: string
          id?: string
          plan: NonNullable<Json>
          user_id: string
          week_start: string
          why_text?: string | null
        }
        Update: {
          created_at?: string
          generation_source?: string
          id?: string
          plan?: NonNullable<Json>
          user_id?: string
          week_start?: string
          why_text?: string | null
        }
        Relationships: []
      }
      whatsapp_groups: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          invite_url: string
          members_estimate: number | null
          name: string
          region: string | null
          sport_id: string | null
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          invite_url: string
          members_estimate?: number | null
          name: string
          region?: string | null
          sport_id?: string | null
          verified?: boolean
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          invite_url?: string
          members_estimate?: number | null
          name?: string
          region?: string | null
          sport_id?: string | null
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_groups_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_message_log: {
        Row: {
          created_at: string
          id: string
          kind: string
          provider_message_id: string | null
          session_id: string | null
          status: string
          template: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          provider_message_id?: string | null
          session_id?: string | null
          status?: string
          template: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          provider_message_id?: string | null
          session_id?: string | null
          status?: string
          template?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_message_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      whatsapp_preferences: {
        Row: {
          opted_in: boolean
          opted_in_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          opted_in?: boolean
          opted_in_at?: string | null
          user_id: string
        }
        Update: {
          opted_in?: boolean
          opted_in_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      wishlist_alert_events: {
        Row: {
          created_at: string
          delivery_accepted: number
          delivery_ambiguous: number
          delivery_cursor: string | null
          delivery_error: string | null
          delivery_failures: number
          delivery_lease_token: string | null
          delivery_lease_until: string | null
          delivery_log_id: string | null
          delivery_next_at: string
          delivery_skipped: number
          delivery_started_at: string | null
          delivery_state: string
          delivery_wishlist_id: string | null
          event_currency: string | null
          event_key: string
          id: number
          kind: string
          new_value: number | null
          old_value: number | null
          processed_at: string | null
          product_id: string
          source_contract: string
          variant_id: string | null
          omni_wishlist_alert_current: Json | null
        }
        ComputedFields: "omni_wishlist_alert_current"
        Insert: {
          created_at?: string
          delivery_accepted?: number
          delivery_ambiguous?: number
          delivery_cursor?: string | null
          delivery_error?: string | null
          delivery_failures?: number
          delivery_lease_token?: string | null
          delivery_lease_until?: string | null
          delivery_log_id?: string | null
          delivery_next_at?: string
          delivery_skipped?: number
          delivery_started_at?: string | null
          delivery_state?: string
          delivery_wishlist_id?: string | null
          event_currency?: string | null
          event_key: string
          id?: number
          kind: string
          new_value?: number | null
          old_value?: number | null
          processed_at?: string | null
          product_id: string
          source_contract?: string
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          delivery_accepted?: number
          delivery_ambiguous?: number
          delivery_cursor?: string | null
          delivery_error?: string | null
          delivery_failures?: number
          delivery_lease_token?: string | null
          delivery_lease_until?: string | null
          delivery_log_id?: string | null
          delivery_next_at?: string
          delivery_skipped?: number
          delivery_started_at?: string | null
          delivery_state?: string
          delivery_wishlist_id?: string | null
          event_currency?: string | null
          event_key?: string
          id?: number
          kind?: string
          new_value?: number | null
          old_value?: number | null
          processed_at?: string | null
          product_id?: string
          source_contract?: string
          variant_id?: string | null
        }
        Relationships: []
      }
      wishlist_alert_log: {
        Row: {
          alert_type: string
          error: string | null
          event_key: string
          id: string
          product_id: string
          provider_message_id: string | null
          recipient_email: string
          sent_at: string
          status: string
          variant_id: string | null
          wishlist_id: string
        }
        ComputedFields: never
        Insert: {
          alert_type: string
          error?: string | null
          event_key: string
          id?: string
          product_id: string
          provider_message_id?: string | null
          recipient_email: string
          sent_at?: string
          status?: string
          variant_id?: string | null
          wishlist_id: string
        }
        Update: {
          alert_type?: string
          error?: string | null
          event_key?: string
          id?: string
          product_id?: string
          provider_message_id?: string | null
          recipient_email?: string
          sent_at?: string
          status?: string
          variant_id?: string | null
          wishlist_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlist_alert_log_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_alert_log_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_alert_log_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_alert_log_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_alert_log_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_alert_log_wishlist_id_fkey"
            columns: ["wishlist_id"]
            isOneToOne: false
            referencedRelation: "wishlists"
            referencedColumns: ["id"]
          },
        ]
      }
      wishlist_alert_preview_audit: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          id: string
          kind: string
          message_id: string | null
          product_slug: string
          product_url: string
          reason: string | null
          recipient_email: string | null
          result: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          id?: string
          kind: string
          message_id?: string | null
          product_slug: string
          product_url: string
          reason?: string | null
          recipient_email?: string | null
          result: string
          template_name: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          message_id?: string | null
          product_slug?: string
          product_url?: string
          reason?: string | null
          recipient_email?: string | null
          result?: string
          template_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlist_alert_preview_audit_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      wishlists: {
        Row: {
          alert_prefs: NonNullable<Json>
          created_at: string
          guest_email: string | null
          id: string
          product_id: string
          unsubscribe_token: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          alert_prefs?: NonNullable<Json>
          created_at?: string
          guest_email?: string | null
          id?: string
          product_id: string
          unsubscribe_token?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          alert_prefs?: NonNullable<Json>
          created_at?: string
          guest_email?: string | null
          id?: string
          product_id?: string
          unsubscribe_token?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      wizard_drafts: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          expires_at: string
          id: string
          step_index: number
          updated_at: string
          user_id: string
          wizard_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          expires_at?: string
          id?: string
          step_index?: number
          updated_at?: string
          user_id: string
          wizard_key: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          expires_at?: string
          id?: string
          step_index?: number
          updated_at?: string
          user_id?: string
          wizard_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "wizard_drafts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wizard_drafts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      xp_antifarm_config: {
        Row: {
          key: string
          updated_at: string
          value: number
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: number
        }
        Update: {
          key?: string
          updated_at?: string
          value?: number
        }
        Relationships: []
      }
      xp_boosts: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          multiplier: number
          order_id: string | null
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          multiplier: number
          order_id?: string | null
          source?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          multiplier?: number
          order_id?: string | null
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "xp_boosts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "xp_boosts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "xp_boosts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_sandbox_welcome_blocking_orders_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "xp_boosts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      xp_events: {
        Row: {
          amount: number
          category: Database["public"]["Enums"]["xp_category"] | null
          created_at: string
          id: string
          metadata: NonNullable<Json>
          reason: Database["public"]["Enums"]["xp_reason"]
          ref_id: string | null
          ref_type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: Database["public"]["Enums"]["xp_category"] | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          reason: Database["public"]["Enums"]["xp_reason"]
          ref_id?: string | null
          ref_type?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          category?: Database["public"]["Enums"]["xp_category"] | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          reason?: Database["public"]["Enums"]["xp_reason"]
          ref_id?: string | null
          ref_type?: string | null
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      commerce_welcome_blocking_orders_v1: {
        Row: {
          id: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          status?: Database["public"]["Enums"]["order_status"] | null
          user_id?: string | null
        }
        Update: {
          id?: string | null
          status?: Database["public"]["Enums"]["order_status"] | null
          user_id?: string | null
        }
        Relationships: []
      }
      community_builder_stats: {
        Row: {
          builder_level: number | null
          referrals_count: number | null
          shares_count: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "profiles_id_auth_users_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "stalled_signups"
            referencedColumns: ["user_id"]
          },
        ]
      }
      fcm_registration_failure_metrics: {
        Row: {
          bucket_hour: string | null
          distinct_users: number | null
          error_code_breakdown: Json | null
          failure_count: number | null
          platform_breakdown: Json | null
          total_occurrences: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      honours_balance: {
        Row: {
          balance: number | null
          last_awarded_at: string | null
          transaction_count: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "honours_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "community_builder_stats"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "honours_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      les_public_products: {
        Row: {
          billing_model: string | null
          catalog_visible: boolean | null
          club_id: string | null
          collection_id: string | null
          compare_at_price_cents: number | null
          created_at: string | null
          currency: string | null
          customer_input_schema: Json | null
          delivery_method: string | null
          description: string | null
          download_limit: number | null
          drop_at: string | null
          early_access_until: string | null
          external_url: string | null
          faq: Json | null
          free_claim_limit: number | null
          fulfillment_type: string | null
          id: string | null
          inventory_policy: string | null
          is_active: boolean | null
          metadata: Json | null
          payment_policy: string | null
          payment_rails: Json | null
          pillars: Json | null
          preorder: boolean | null
          price_cents: number | null
          primary_media: string | null
          product_kind: string | null
          publish_at: string | null
          requires_package: boolean | null
          slug: string | null
          sort: number | null
          spin_frames: Json | null
          status: Database["public"]["Enums"]["store_entity_status"] | null
          thumb_url: string | null
          title: string | null
          unlock_level: number | null
          updated_at: string | null
          upsell_product_id: string | null
          variants: Json | null
          video_aspect: number | null
          video_height: number | null
          video_poster_url: string | null
          video_url: string | null
          video_width: number | null
        }
        ComputedFields: never
        Insert: {
          billing_model?: string | null
          catalog_visible?: boolean | null
          club_id?: string | null
          collection_id?: string | null
          compare_at_price_cents?: number | null
          created_at?: string | null
          currency?: string | null
          customer_input_schema?: Json | null
          delivery_method?: string | null
          description?: string | null
          download_limit?: number | null
          drop_at?: string | null
          early_access_until?: string | null
          external_url?: string | null
          faq?: Json | null
          free_claim_limit?: number | null
          fulfillment_type?: string | null
          id?: string | null
          inventory_policy?: string | null
          is_active?: boolean | null
          metadata?: never
          payment_policy?: string | null
          payment_rails?: Json | null
          pillars?: Json | null
          preorder?: boolean | null
          price_cents?: number | null
          primary_media?: string | null
          product_kind?: string | null
          publish_at?: string | null
          requires_package?: boolean | null
          slug?: string | null
          sort?: number | null
          spin_frames?: Json | null
          status?: Database["public"]["Enums"]["store_entity_status"] | null
          thumb_url?: string | null
          title?: string | null
          unlock_level?: number | null
          updated_at?: string | null
          upsell_product_id?: string | null
          variants?: never
          video_aspect?: number | null
          video_height?: number | null
          video_poster_url?: string | null
          video_url?: string | null
          video_width?: number | null
        }
        Update: {
          billing_model?: string | null
          catalog_visible?: boolean | null
          club_id?: string | null
          collection_id?: string | null
          compare_at_price_cents?: number | null
          created_at?: string | null
          currency?: string | null
          customer_input_schema?: Json | null
          delivery_method?: string | null
          description?: string | null
          download_limit?: number | null
          drop_at?: string | null
          early_access_until?: string | null
          external_url?: string | null
          faq?: Json | null
          free_claim_limit?: number | null
          fulfillment_type?: string | null
          id?: string | null
          inventory_policy?: string | null
          is_active?: boolean | null
          metadata?: never
          payment_policy?: string | null
          payment_rails?: Json | null
          pillars?: Json | null
          preorder?: boolean | null
          price_cents?: number | null
          primary_media?: string | null
          product_kind?: string | null
          publish_at?: string | null
          requires_package?: boolean | null
          slug?: string | null
          sort?: number | null
          spin_frames?: Json | null
          status?: Database["public"]["Enums"]["store_entity_status"] | null
          thumb_url?: string | null
          title?: string | null
          unlock_level?: number | null
          updated_at?: string | null
          upsell_product_id?: string | null
          variants?: never
          video_aspect?: number | null
          video_height?: number | null
          video_poster_url?: string | null
          video_url?: string | null
          video_width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "products_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_collection_fk"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "store_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      les_public_store_settings: {
        Row: {
          key: string | null
          updated_at: string | null
          value: Json | null
        }
        ComputedFields: never
        Insert: {
          key?: string | null
          updated_at?: string | null
          value?: Json | null
        }
        Update: {
          key?: string | null
          updated_at?: string | null
          value?: Json | null
        }
        Relationships: []
      }
      organizer_earnings: {
        Row: {
          in_flight_cents: number | null
          lifetime_commission: number | null
          lifetime_gross: number | null
          lifetime_net: number | null
          lifetime_orders: number | null
          organizer_user_id: string | null
          paid_out_cents: number | null
          pending_payout_cents: number | null
          unbatched_net_cents: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      reward_points_balance: {
        Row: {
          balance: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      session_participants_host: {
        Row: {
          attended_at: string | null
          confirmed_at: string | null
          id: string | null
          joined_at: string | null
          last_payment_id: string | null
          moderated_at: string | null
          moderated_by: string | null
          moderation_reason: string | null
          moderation_status: string | null
          position: string | null
          reconfirmed_at: string | null
          reference_id: string | null
          rsvp_at: string | null
          rsvp_eta_min: number | null
          rsvp_status: string | null
          session_id: string | null
          status: Database["public"]["Enums"]["participant_status"] | null
          user_id: string | null
          venue_type_at_attended: string | null
          weather_tone_at_attended: string | null
        }
        ComputedFields: never
        Insert: {
          attended_at?: string | null
          confirmed_at?: string | null
          id?: string | null
          joined_at?: string | null
          last_payment_id?: string | null
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          moderation_status?: string | null
          position?: string | null
          reconfirmed_at?: string | null
          reference_id?: string | null
          rsvp_at?: string | null
          rsvp_eta_min?: number | null
          rsvp_status?: string | null
          session_id?: string | null
          status?: Database["public"]["Enums"]["participant_status"] | null
          user_id?: string | null
          venue_type_at_attended?: string | null
          weather_tone_at_attended?: string | null
        }
        Update: {
          attended_at?: string | null
          confirmed_at?: string | null
          id?: string | null
          joined_at?: string | null
          last_payment_id?: string | null
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          moderation_status?: string | null
          position?: string | null
          reconfirmed_at?: string | null
          reference_id?: string | null
          rsvp_at?: string | null
          rsvp_eta_min?: number | null
          rsvp_status?: string | null
          session_id?: string | null
          status?: Database["public"]["Enums"]["participant_status"] | null
          user_id?: string | null
          venue_type_at_attended?: string | null
          weather_tone_at_attended?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_poll_results: {
        Row: {
          closed_at: string | null
          closes_at: string | null
          counts: Json | null
          options: Json | null
          poll_id: string | null
          question: string | null
          session_id: string | null
          total_votes: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "session_polls_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      stalled_signups: {
        Row: {
          display_name: string | null
          email: string | null
          has_no_profile: boolean | null
          onboarded: boolean | null
          phone: string | null
          signed_up_at: string | null
          signup_day: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      store_omni_events_v1: {
        Row: {
          aggregate_id: string | null
          aggregate_kind: string | null
          aggregate_revision: number | null
          event_id: string | null
          event_type: string | null
          idempotency_key: string | null
          occurred_at: string | null
          payload: Json | null
          schema_version: number | null
          transaction_identity: string | null
        }
        ComputedFields: never
        Insert: {
          aggregate_id?: string | null
          aggregate_kind?: string | null
          aggregate_revision?: number | null
          event_id?: string | null
          event_type?: string | null
          idempotency_key?: string | null
          occurred_at?: string | null
          payload?: Json | null
          schema_version?: number | null
          transaction_identity?: string | null
        }
        Update: {
          aggregate_id?: string | null
          aggregate_kind?: string | null
          aggregate_revision?: number | null
          event_id?: string | null
          event_type?: string | null
          idempotency_key?: string | null
          occurred_at?: string | null
          payload?: Json | null
          schema_version?: number | null
          transaction_identity?: string | null
        }
        Relationships: []
      }
      store_public_product_images: {
        Row: {
          alt: string | null
          id: string | null
          position: number | null
          product_id: string | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          alt?: string | null
          id?: string | null
          position?: number | null
          product_id?: string | null
          url?: string | null
        }
        Update: {
          alt?: string | null
          id?: string | null
          position?: number | null
          product_id?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_public_product_media_slots: {
        Row: {
          alt: string | null
          asset_id: string | null
          asset_path: string | null
          gallery_image_id: string | null
          gallery_url: string | null
          product_id: string | null
          slot_key: string | null
          variant_id: string | null
          version: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "store_product_media_slots_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "store_media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_gallery_image_id_fkey"
            columns: ["gallery_image_id"]
            isOneToOne: false
            referencedRelation: "product_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_gallery_image_id_fkey"
            columns: ["gallery_image_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_product_media_slots_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      store_public_product_packages: {
        Row: {
          campaign_eligible: boolean | null
          code: string | null
          id: string | null
          included_items: Json | null
          price_cents: number | null
          product_id: string | null
          sort: number | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_eligible?: boolean | null
          code?: string | null
          id?: string | null
          included_items?: Json | null
          price_cents?: number | null
          product_id?: string | null
          sort?: number | null
          title?: string | null
        }
        Update: {
          campaign_eligible?: boolean | null
          code?: string | null
          id?: string | null
          included_items?: Json | null
          price_cents?: number | null
          product_id?: string | null
          sort?: number | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_packages_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_packages_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_packages_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_public_product_variants: {
        Row: {
          available: number | null
          color: string | null
          gtin: string | null
          id: string | null
          mpn: string | null
          package_id: string | null
          price_cents: number | null
          product_id: string | null
          size: string | null
          sku: string | null
          sort: number | null
          stock: number | null
        }
        ComputedFields: never
        Insert: {
          available?: never
          color?: string | null
          gtin?: string | null
          id?: string | null
          mpn?: string | null
          package_id?: string | null
          price_cents?: number | null
          product_id?: string | null
          size?: string | null
          sku?: string | null
          sort?: number | null
          stock?: number | null
        }
        Update: {
          available?: never
          color?: string | null
          gtin?: string | null
          id?: string | null
          mpn?: string | null
          package_id?: string | null
          price_cents?: number | null
          product_id?: string | null
          size?: string | null
          sku?: string | null
          sort?: number | null
          stock?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "product_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "store_public_product_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_public_products: {
        Row: {
          billing_model: string | null
          catalog_visible: boolean | null
          club_id: string | null
          collection_id: string | null
          compare_at_price_cents: number | null
          created_at: string | null
          currency: string | null
          customer_input_schema: Json | null
          delivery_method: string | null
          description: string | null
          download_limit: number | null
          drop_at: string | null
          early_access_until: string | null
          external_url: string | null
          faq: Json | null
          free_claim_limit: number | null
          fulfillment_type: string | null
          id: string | null
          inventory_policy: string | null
          is_active: boolean | null
          metadata: Json | null
          payment_policy: string | null
          pillars: Json | null
          preorder: boolean | null
          price_cents: number | null
          primary_media: string | null
          product_kind: string | null
          publish_at: string | null
          requires_package: boolean | null
          slug: string | null
          sort: number | null
          spin_frames: Json | null
          status: Database["public"]["Enums"]["store_entity_status"] | null
          thumb_url: string | null
          title: string | null
          unlock_level: number | null
          updated_at: string | null
          upsell_product_id: string | null
          video_aspect: number | null
          video_height: number | null
          video_poster_url: string | null
          video_url: string | null
          video_width: number | null
        }
        ComputedFields: never
        Insert: {
          billing_model?: string | null
          catalog_visible?: boolean | null
          club_id?: string | null
          collection_id?: string | null
          compare_at_price_cents?: number | null
          created_at?: string | null
          currency?: string | null
          customer_input_schema?: Json | null
          delivery_method?: string | null
          description?: string | null
          download_limit?: number | null
          drop_at?: string | null
          early_access_until?: string | null
          external_url?: string | null
          faq?: Json | null
          free_claim_limit?: number | null
          fulfillment_type?: string | null
          id?: string | null
          inventory_policy?: string | null
          is_active?: boolean | null
          metadata?: never
          payment_policy?: string | null
          pillars?: Json | null
          preorder?: boolean | null
          price_cents?: number | null
          primary_media?: string | null
          product_kind?: string | null
          publish_at?: string | null
          requires_package?: boolean | null
          slug?: string | null
          sort?: number | null
          spin_frames?: Json | null
          status?: Database["public"]["Enums"]["store_entity_status"] | null
          thumb_url?: string | null
          title?: string | null
          unlock_level?: number | null
          updated_at?: string | null
          upsell_product_id?: string | null
          video_aspect?: number | null
          video_height?: number | null
          video_poster_url?: string | null
          video_url?: string | null
          video_width?: number | null
        }
        Update: {
          billing_model?: string | null
          catalog_visible?: boolean | null
          club_id?: string | null
          collection_id?: string | null
          compare_at_price_cents?: number | null
          created_at?: string | null
          currency?: string | null
          customer_input_schema?: Json | null
          delivery_method?: string | null
          description?: string | null
          download_limit?: number | null
          drop_at?: string | null
          early_access_until?: string | null
          external_url?: string | null
          faq?: Json | null
          free_claim_limit?: number | null
          fulfillment_type?: string | null
          id?: string | null
          inventory_policy?: string | null
          is_active?: boolean | null
          metadata?: never
          payment_policy?: string | null
          pillars?: Json | null
          preorder?: boolean | null
          price_cents?: number | null
          primary_media?: string | null
          product_kind?: string | null
          publish_at?: string | null
          requires_package?: boolean | null
          slug?: string | null
          sort?: number | null
          spin_frames?: Json | null
          status?: Database["public"]["Enums"]["store_entity_status"] | null
          thumb_url?: string | null
          title?: string | null
          unlock_level?: number | null
          updated_at?: string | null
          upsell_product_id?: string | null
          video_aspect?: number | null
          video_height?: number | null
          video_poster_url?: string | null
          video_url?: string | null
          video_width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "products_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_collection_fk"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "store_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "les_public_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "store_public_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_sandbox_welcome_blocking_orders_v1: {
        Row: {
          id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          user_id?: string | null
        }
        Update: {
          id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _internal_membership_tier: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["membership_tier"]
      }
      _license_codes_encryption_key: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      _license_entitlement_authorized: {
        Args: {
          p_caller: string
          p_email_hash: string
          p_ent_user: string
          p_expires_at: string
          p_guest_email: string
          p_guest_token: string
          p_order_token: string
          p_order_user: string
        }
        Returns: boolean
      }
      _membership_grant_active_v1: {
        Args: {
          m: Omit<
            Database["public"]["Tables"]["memberships"]["Row"],
            Database["public"]["Tables"]["memberships"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _membership_real_payment_v1: {
        Args: {
          m: Omit<
            Database["public"]["Tables"]["memberships"]["Row"],
            Database["public"]["Tables"]["memberships"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _membership_real_payment_v1_base: {
        Args: {
          m: Omit<
            Database["public"]["Tables"]["memberships"]["Row"],
            Database["public"]["Tables"]["memberships"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _membership_sandbox_actor_allowed_v1: {
        Args: { _user_id: string }
        Returns: boolean
      }
      _notif_category_allowed: {
        Args: {
          _cat: Database["public"]["Enums"]["notification_category"]
          _uid: string
        }
        Returns: boolean
      }
      _payment_admin_v2: { Args: { a: string }; Returns: boolean }
      _payment_authority_lock_v2: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      _payment_duitnow_ready_v2: {
        Args: {
          s: Omit<
            Database["public"]["Tables"]["hitpay_settings"]["Row"],
            Database["public"]["Tables"]["hitpay_settings"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _payment_hitpay_ready_v2: { Args: { m: string }; Returns: boolean }
      _payment_locked_v2: { Args: { d: string; k: string }; Returns: boolean }
      _payment_product_ready_v2: {
        Args: { d: string; k: string; r: Json }
        Returns: boolean
      }
      _payment_rail_shape_v2: { Args: { r: Json }; Returns: boolean }
      _payment_rails_reduction_v2: {
        Args: { newr: Json; oldr: Json }
        Returns: boolean
      }
      _payment_staff_v2: { Args: { a: string }; Returns: boolean }
      _payment_vault_ready_v2: { Args: { m: string }; Returns: boolean }
      _payment_whatsapp_ready_v2: {
        Args: {
          s: Omit<
            Database["public"]["Tables"]["hitpay_settings"]["Row"],
            Database["public"]["Tables"]["hitpay_settings"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _place_lineup_spot: {
        Args: {
          p_is_host_move: boolean
          p_moved_by: string
          p_session_id: string
          p_slot_key: string
          p_team_index: number
          p_user_id: string
        }
        Returns: Json
      }
      _session_lineup_capacity: {
        Args: {
          p_formation: string
          p_play_format: string
          p_position_limits: Json
          p_sport_name: string
          p_team_count: number
        }
        Returns: number
      }
      _try_host_session_cap_lock: { Args: { p_host: string }; Returns: boolean }
      _wishlist_alerts_notify: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      accept_league_conduct: {
        Args: { p_season_id: string; p_version_hash: string }
        Returns: {
          accepted_at: string
          id: string
          season_id: string
          user_id: string
          version_hash: string
        }
        SetofOptions: {
          from: "*"
          to: "league_conduct_acceptances"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      activate_xp_boosts_for_order: {
        Args: { _order_id: string }
        Returns: undefined
      }
      ad_runtime_conversion_credentials_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      add_store_cart_line: {
        Args: {
          _cart_id: string
          _line_key: string
          _quantity: number
          _snapshot: Json
          _user_id: string
          _variant_id: string
        }
        Returns: string
      }
      add_store_preview_line: {
        Args: {
          _actor: string
          _cart: string
          _line_key: string
          _quantity: number
          _snapshot: Json
          _variant: string
        }
        Returns: string
      }
      admin_account_truth: {
        Args: {
          p_actor: string
          p_from: string
          p_include_internal: boolean
          p_recent_limit: number
          p_to: string
        }
        Returns: Json
      }
      admin_activate_store_duitnow_qr: {
        Args: {
          p_account_name: string
          p_actor: string
          p_file_path: string
          p_history_id: string
          p_merchant_name: string
          p_url: string
          p_verify_result: Json
        }
        Returns: Json
      }
      admin_add_product_license_codes: {
        Args: { p_actor: string; p_codes: string[]; p_product_id: string }
        Returns: Json
      }
      admin_broadcast_notification: {
        Args: { _body: string; _link?: string; _title: string }
        Returns: number
      }
      admin_confirm_product_payment_rails_v1: {
        Args: {
          p_actor: string
          p_configuration_revision: string
          p_effective: Json
          p_key: string
          p_product_id: string
          p_rails: Json
          p_revision: string
        }
        Returns: Json
      }
      admin_end_gift_v2: {
        Args: {
          p_reason?: string
          p_tier: Database["public"]["Enums"]["membership_tier"]
          p_user_id: string
        }
        Returns: Json
      }
      admin_free_claim_summary_v1: { Args: { p_actor: string }; Returns: Json }
      admin_gift_membership_v2: {
        Args: {
          p_kind: string
          p_note?: string
          p_quantity: number
          p_request_id: string
          p_tier: Database["public"]["Enums"]["membership_tier"]
          p_unit: string
          p_user_id: string
        }
        Returns: Json
      }
      admin_grant_membership: {
        Args: {
          _cycle?: string
          _note?: string
          _tier: Database["public"]["Enums"]["membership_tier"]
          _user_id: string
        }
        Returns: string
      }
      admin_grant_timed_membership: {
        Args: {
          p_kind: string
          p_note?: string
          p_quantity: number
          p_request_id: string
          p_tier: Database["public"]["Enums"]["membership_tier"]
          p_unit: string
          p_user_id: string
        }
        Returns: string
      }
      admin_initial_sandbox_setup_status_v1: {
        Args: { p_actor: string }
        Returns: boolean
      }
      admin_initial_sandbox_setup_v1: {
        Args: {
          p_actor: string
          p_api_key: string
          p_salt: string
          p_standby_salt?: string
        }
        Returns: boolean
      }
      admin_list_membership_grants: {
        Args: { p_include_ended?: boolean; p_limit?: number; p_offset?: number }
        Returns: {
          display_name: string
          expires_at: string
          gifter_display_name: string
          gifter_username: string
          grant_id: string
          granted_at: string
          is_active: boolean
          kind: string
          note_internal: string
          revoke_reason: string
          revoked_at: string
          starts_at: string
          tier: string
          user_id: string
          username: string
        }[]
      }
      admin_list_memberships: {
        Args: {
          _limit?: number
          _offset?: number
          _q?: string
          _status?: string
          _tier?: string
        }
        Returns: {
          avatar_url: string
          cancel_at_period_end: boolean
          display_name: string
          effective_status: string
          id: string
          period_end: string
          period_start: string
          provider: string
          status: string
          tier: string
          updated_at: string
          user_id: string
          username: string
        }[]
      }
      admin_list_public_schema_metadata: {
        Args: { _include_columns: boolean; _table_names: string[] }
        Returns: {
          column_name: string
          data_type: string
          is_nullable: boolean
          ordinal_position: number
          table_name: string
        }[]
      }
      admin_membership_kpis: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_payment_configuration_authority_v2: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_payment_readiness_v2: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_product_publication_snapshot_v1: {
        Args: { p_product_id: string }
        Returns: Json
      }
      admin_product_rail_snapshot_v1: {
        Args: { p_product_id: string }
        Returns: Json
      }
      admin_queue_product_launch_campaign: {
        Args: {
          p_actor_id: string
          p_audience: Json
          p_body: string
          p_channels_not_queued: Json
          p_channels_queued: Json
          p_confirm_nonce: string
          p_product_id: string
          p_reason: string
          p_scheduled_at: string
          p_target_segment: string
          p_title: string
          p_url: string
        }
        Returns: Json
      }
      admin_reconcile_product_launch_campaign_confirmation: {
        Args: { p_actor_id: string; p_confirm_nonce: string }
        Returns: Json
      }
      admin_remove_store_duitnow_qr: {
        Args: { p_actor: string }
        Returns: Json
      }
      admin_reset_test_membership: {
        Args: { _note?: string; _user_id: string }
        Returns: undefined
      }
      admin_revoke_membership: {
        Args: {
          _hard?: boolean
          _note?: string
          _tier: Database["public"]["Enums"]["membership_tier"]
          _user_id: string
        }
        Returns: undefined
      }
      admin_save_hitpay_credentials_v2: {
        Args: {
          p_actor: string
          p_mode: string
          p_revision: string
          p_values: Json
        }
        Returns: Json
      }
      admin_set_ad_conversion_secret_v1: {
        Args: { p_actor: string; p_slot: string; p_value: string }
        Returns: Json
      }
      admin_set_order_production_lock:
        | {
            Args: {
              p_actor: string
              p_locked: boolean
              p_note?: string
              p_order_id: string
            }
            Returns: {
              attribution: Json | null
              barakah_contribution_cents: number
              base_currency: string
              bundle_discount_cents: number
              carrier: string | null
              commerce_quote: Json | null
              commission_cents: number | null
              commission_rate_bps_snapshot: number | null
              created_at: string
              currency: string
              delivered_at: string | null
              discount_code_id: string | null
              discount_released: boolean
              fx_rate_snapshot: Json | null
              guest_email: string | null
              guest_expires_at: string | null
              guest_token: string | null
              gwp_offer_id: string | null
              id: string
              member_discount_cents: number
              member_discount_pct: number
              member_shipping_discount_cents: number
              member_tier_snapshot: string | null
              net_to_organizer_cents: number | null
              notes: string | null
              organizer_user_id: string | null
              packed_at: string | null
              paid_at: string | null
              payment_method: string | null
              payment_mode: string | null
              production_locked_at: string | null
              production_locked_by: string | null
              refund_of_order_id: string | null
              reservation_expires_at: string | null
              reservation_released: boolean
              reward_amount_cents: number
              reward_code: string | null
              reward_free_shipping: boolean
              reward_percent: number | null
              reward_shipping_discount_cents: number
              shipped_at: string | null
              shipping_address: string | null
              shipping_cents: number
              shipping_city: string | null
              shipping_country: string | null
              shipping_name: string | null
              shipping_phone: string | null
              shipping_postcode: string | null
              shipping_rate_id: string | null
              signup_discount_cents: number
              signup_discount_pct: number | null
              status: Database["public"]["Enums"]["order_status"]
              stock_restored: boolean
              store_slug: string
              subtotal_cents: number
              total_cents: number
              tracking_number: string | null
              tracking_url: string | null
              updated_at: string
              user_id: string | null
              volume_discount_cents: number
            }
            SetofOptions: {
              from: "*"
              to: "orders"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: { p_locked: boolean; p_note?: string; p_order_id: string }
            Returns: {
              attribution: Json | null
              barakah_contribution_cents: number
              base_currency: string
              bundle_discount_cents: number
              carrier: string | null
              commerce_quote: Json | null
              commission_cents: number | null
              commission_rate_bps_snapshot: number | null
              created_at: string
              currency: string
              delivered_at: string | null
              discount_code_id: string | null
              discount_released: boolean
              fx_rate_snapshot: Json | null
              guest_email: string | null
              guest_expires_at: string | null
              guest_token: string | null
              gwp_offer_id: string | null
              id: string
              member_discount_cents: number
              member_discount_pct: number
              member_shipping_discount_cents: number
              member_tier_snapshot: string | null
              net_to_organizer_cents: number | null
              notes: string | null
              organizer_user_id: string | null
              packed_at: string | null
              paid_at: string | null
              payment_method: string | null
              payment_mode: string | null
              production_locked_at: string | null
              production_locked_by: string | null
              refund_of_order_id: string | null
              reservation_expires_at: string | null
              reservation_released: boolean
              reward_amount_cents: number
              reward_code: string | null
              reward_free_shipping: boolean
              reward_percent: number | null
              reward_shipping_discount_cents: number
              shipped_at: string | null
              shipping_address: string | null
              shipping_cents: number
              shipping_city: string | null
              shipping_country: string | null
              shipping_name: string | null
              shipping_phone: string | null
              shipping_postcode: string | null
              shipping_rate_id: string | null
              signup_discount_cents: number
              signup_discount_pct: number | null
              status: Database["public"]["Enums"]["order_status"]
              stock_restored: boolean
              store_slug: string
              subtotal_cents: number
              total_cents: number
              tracking_number: string | null
              tracking_url: string | null
              updated_at: string
              user_id: string | null
              volume_discount_cents: number
            }
            SetofOptions: {
              from: "*"
              to: "orders"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      admin_set_product_payment_rails_atomic: {
        Args: { p_actor: string; p_product_id: string; p_rails: Json }
        Returns: Json
      }
      admin_update_domain_rule: {
        Args: {
          p_actor: string
          p_domain: string
          p_enabled: boolean
          p_rail: string
        }
        Returns: Json
      }
      admin_update_payment_rail: {
        Args: { p_actor: string; p_enabled: boolean; p_rail: string }
        Returns: Json
      }
      admin_update_whatsapp_duitnow: {
        Args: {
          p_actor: string
          p_duitnow_account_name: string
          p_duitnow_account_number: string
          p_duitnow_qr_image_url: string
          p_whatsapp_number: string
        }
        Returns: Json
      }
      admin_update_whatsapp_duitnow_v2: {
        Args: {
          p_actor: string
          p_duitnow_account_name: string
          p_duitnow_account_number: string
          p_duitnow_qr_image_url: string
          p_revision: string
          p_whatsapp_number: string
        }
        Returns: Json
      }
      advance_free_recurring_sessions: {
        Args: { p_limit?: number }
        Returns: number
      }
      advance_session_statuses: {
        Args: Record<PropertyKey, never>
        Returns: {
          completed: number
          started: number
        }[]
      }
      append_merchant_order_note_v1: {
        Args: {
          p_actor: string
          p_body: string
          p_internal: boolean
          p_operation: string
          p_order: string
        }
        Returns: Json
      }
      apply_membership_charge_v2: {
        Args: {
          p_amount_cents: number
          p_charge_id: string
          p_currency: string
          p_mode: string
          p_occurred_at: string
          p_reference: string
          p_status: string
          p_subscription_id: string
        }
        Returns: Json
      }
      apply_membership_event: {
        Args: {
          _cycle: string
          _event_id: string
          _event_type: string
          _payload: Json
          _provider: Database["public"]["Enums"]["membership_provider"]
          _provider_ref: string
          _provider_time?: string
          _recurring_id?: string
          _status: Database["public"]["Enums"]["membership_status"]
          _tier: Database["public"]["Enums"]["membership_tier"]
          _user_id: string
        }
        Returns: Json
      }
      apply_product_seo_patch: {
        Args: {
          p_faq?: Json
          p_metadata_patch: Json
          p_pillars?: Json
          p_product_id: string
        }
        Returns: Json
      }
      apply_review_attendance: { Args: { p_review_id: string }; Returns: Json }
      approve_club_join_request: {
        Args: { _request_id: string }
        Returns: undefined
      }
      approve_historical_membership_receipt_v2: {
        Args: { p_actor: string; p_intent_id: string }
        Returns: Json
      }
      approve_store_manual_payment_v1: {
        Args: { p_actor: string; p_payment_id: string }
        Returns: Json
      }
      arena_finalize_atomic: { Args: { _session_id: string }; Returns: Json }
      article_comment_text_is_safe: {
        Args: { _text: string }
        Returns: boolean
      }
      assert_club_fixture: {
        Args: { _away_club_id: string; _home_club_id: string }
        Returns: undefined
      }
      assert_commerce_free_reward_admin_v1: {
        Args: { p_actor: string }
        Returns: undefined
      }
      assert_commerce_free_reward_v1: {
        Args: { p_quote: Json; p_user: string }
        Returns: undefined
      }
      assert_refund_allowed: {
        Args: { p_amount_cents: number; p_order_id: string }
        Returns: Json
      }
      assert_store_checkout_binding_v1: {
        Args: { p_mode: string; p_order_id: string; p_revision: number }
        Returns: undefined
      }
      assign_club_side: {
        Args: { _session_id: string; _user_id: string }
        Returns: string
      }
      assign_order_operational_shipping_v1: {
        Args: {
          p_actor: string
          p_expected: string
          p_operation: string
          p_order: string
          p_rate: string
        }
        Returns: Json
      }
      attendance_anomaly_sweep: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      attendance_device_hash: { Args: { _device_id: string }; Returns: string }
      attendance_evaluate: {
        Args: {
          _device_hash?: string
          _scanner_geo?: Json
          _session_id: string
          _user_id: string
        }
        Returns: Json
      }
      audit_zero_policy_tables: {
        Args: Record<PropertyKey, never>
        Returns: {
          policy_count: number
          relname: string
          rls_enabled: boolean
        }[]
      }
      authorize_store_download_ticket_v2: {
        Args: { p_commit_id: string; p_prepared: Json; p_ticket: string }
        Returns: Json
      }
      auto_grant_referral_memberships: {
        Args: { _days?: number; _top_n?: number }
        Returns: Json
      }
      award_golden_session_tier_bonus: {
        Args: { _base?: number; _session_id: string; _user_id: string }
        Returns: undefined
      }
      award_session_attendance_xp: {
        Args: { _base_amount: number; _session_id: string; _user_id: string }
        Returns: number
      }
      award_session_mvp: {
        Args: {
          _ai_suggested?: boolean
          _category: Database["public"]["Enums"]["mvp_category"]
          _reason?: string
          _session_id: string
          _user_id: string
        }
        Returns: string
      }
      award_xp: {
        Args: {
          _amount: number
          _meta?: Json
          _reason: Database["public"]["Enums"]["xp_reason"]
          _ref_id?: string
          _ref_type?: string
          _user_id: string
        }
        Returns: undefined
      }
      backfill_membership_grants_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      backfill_store_media_references: {
        Args: {
          p_actor: string
          p_limit?: number
          p_request: string
          p_source: string
        }
        Returns: Json
      }
      begin_store_payment_attempt: {
        Args: { _mode: string; _order_id: string; _quote_hash: string }
        Returns: Json
      }
      begin_store_payment_attempt_v2: {
        Args: {
          p_mode: string
          p_order_id: string
          p_quote_hash: string
          p_revision: number
        }
        Returns: Json
      }
      bind_legacy_team_currency: { Args: { _team_id: string }; Returns: string }
      bounded_store_media_reference_value:
        | {
            Args: { p_value: Json }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.bounded_store_media_reference_value(p_value => text), public.bounded_store_media_reference_value(p_value => jsonb). Try renaming the parameters or the function itself in the database so function overloading can be resolved"[]
          }
        | {
            Args: { p_value: string }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.bounded_store_media_reference_value(p_value => text), public.bounded_store_media_reference_value(p_value => jsonb). Try renaming the parameters or the function itself in the database so function overloading can be resolved"[]
          }
      bump_store_customer_change_hint_v1: {
        Args: { p_user: string }
        Returns: undefined
      }
      can_access_session_chat: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      can_chat_in_session: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      can_control_arena: { Args: { p_session: string }; Returns: boolean }
      can_read_league_mvp_vote: {
        Args: { _fixture_id: string; _uid: string; _voter_id: string }
        Returns: boolean
      }
      can_read_tournament_mvp_vote: {
        Args: { _match_id: string; _uid: string; _voter_id: string }
        Returns: boolean
      }
      can_view_gallery_album: {
        Args: { _album_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_gallery_item: {
        Args: { _item_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_session: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      cancel_membership_autorenew: {
        Args: { _tier: Database["public"]["Enums"]["membership_tier"] }
        Returns: undefined
      }
      cancel_session_with_audit: {
        Args: { _session_id: string }
        Returns: Json
      }
      cancel_tournament_registration: {
        Args: { _reason?: string; _registration_id: string }
        Returns: Json
      }
      captain_add_league_match_event: {
        Args: {
          p_fixture_id: string
          p_kind: string
          p_minute?: number
          p_note?: string
          p_player_id: string
          p_team_id: string
        }
        Returns: string
      }
      captain_remove_league_match_event: {
        Args: { p_event_id: string }
        Returns: undefined
      }
      check_email_send_failures: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      checkin_with_qr_self: {
        Args: { _session_id: string; _token: string }
        Returns: Json
      }
      checkin_with_rotating_code: {
        Args: { _code: string; _geo: Json; _session_id: string }
        Returns: Json
      }
      checkout_store_preview_cart: {
        Args: {
          _actor: string
          _cart: string
          _expected_rows: Json
          _items: Json
          _quote: Json
          _shipping: Json
        }
        Returns: string
      }
      claim_ai_call_slot: {
        Args: {
          _max_session: number
          _max_tries: number
          _session_id: string
          _try_number: number
          _user_id: string
        }
        Returns: Json
      }
      claim_fcm_token: {
        Args: { _platform: string; _token: string; _user_agent?: string }
        Returns: undefined
      }
      claim_free_product: {
        Args: {
          _email: string
          _idempotency_key: string
          _product_id: string
          _shipping: Json
          _variant_id: string
        }
        Returns: Json
      }
      claim_guest_session_review: {
        Args: {
          p_claim_token_hash: string
          p_email_hash: string
          p_review_id: string
          p_user_id: string
        }
        Returns: Json
      }
      claim_lineup_spot: {
        Args: { p_session_id: string; p_slot_key: string; p_team_index: number }
        Returns: Json
      }
      claim_membership_checkout_slot: {
        Args: {
          _amount_cents: number
          _currency: string
          _cycle: string
          _switch_retired_id?: string
          _tier: Database["public"]["Enums"]["membership_tier"]
          _user_id: string
        }
        Returns: Json
      }
      claim_membership_checkout_slot_v2: {
        Args: {
          p_amount_cents: number
          p_currency: string
          p_cycle: string
          p_mode: string
          p_tier: Database["public"]["Enums"]["membership_tier"]
          p_user_id: string
        }
        Returns: Json
      }
      claim_my_receipt_ocr: { Args: { _payment_id: string }; Returns: string }
      claim_product_launch_announcement: {
        Args: { p_product_id: string }
        Returns: Json
      }
      claim_purchase_emission: { Args: { _order_id: string }; Returns: Json }
      claim_receipt_ocr: { Args: { _payment_id: string }; Returns: boolean }
      claim_season_close_job: {
        Args: { _worker_id: string }
        Returns: {
          dedupe_key: string
          format: string
          job_id: string
          season_id: string
        }[]
      }
      claim_store_manual_payment_v1: {
        Args: {
          p_actor: string
          p_allow_create: boolean
          p_guest_token: string
          p_order_id: string
          p_path: string
          p_quote_hash: string
          p_rail: string
        }
        Returns: Json
      }
      claim_store_manual_payment_v2: {
        Args: {
          p_actor: string
          p_allow_create: boolean
          p_guest_token: string
          p_mode: string
          p_order_id: string
          p_path: string
          p_quote_hash: string
          p_rail: string
          p_revision: number
        }
        Returns: Json
      }
      claim_store_paid_deliveries: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          created_at: string
          id: string
          kind: string
          last_error: string | null
          lease_id: string | null
          lease_until: string | null
          next_attempt_at: string
          order_id: string
          recipient_user_id: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "store_paid_delivery_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_support_deliveries: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted_token_ids: string[]
          attempts: number
          channel: string
          created_at: string
          history_id: string
          id: string
          last_error: string | null
          lease_id: string | null
          lease_until: string | null
          message_id: string
          next_attempt_at: string
          notification_id: string
          status: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_delivery_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_whatsapp_order: {
        Args: {
          _caller_user_id?: string
          _guest_token?: string
          _order_id: string
          _verified_quote_hash?: string
        }
        Returns: Json
      }
      classify_account: {
        Args: {
          _kind: Database["public"]["Enums"]["account_kind"]
          _reason?: string
          _user_id: string
        }
        Returns: {
          account_kind: Database["public"]["Enums"]["account_kind"]
          classified_at: string
          classified_by: string | null
          reason: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "account_classifications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      clear_branding_icon: { Args: Record<PropertyKey, never>; Returns: string }
      clear_branding_social_asset: { Args: { p_slot: string }; Returns: string }
      close_session_poll: { Args: { _poll_id: string }; Returns: undefined }
      club_allows_direct_join: { Args: { _club_id: string }; Returns: boolean }
      commerce_free_reward_quote_v1: {
        Args: { p_currency: string; p_lines: Json; p_user: string }
        Returns: Json
      }
      commerce_free_reward_scope_shape_v1: {
        Args: { p_scope: Json; p_targets: Json }
        Returns: boolean
      }
      commerce_my_free_reward_receipt_v1: {
        Args: { p_claim_order_id?: string }
        Returns: Json
      }
      complete_store_payment_attempt: {
        Args: {
          _attempt_token: string
          _mode: string
          _order_id: string
          _provider_ref: string
          _url: string
        }
        Returns: string
      }
      configure_commerce_free_reward_v1: {
        Args: {
          p_actor: string
          p_expected: string
          p_key: string
          p_policy: Json
          p_source: string
        }
        Returns: Json
      }
      confirm_flex_match_result: {
        Args: {
          p_confirm: boolean
          p_dispute_note?: string
          p_result_id: string
        }
        Returns: Json
      }
      confirm_league_match_sheet: {
        Args: { _fixture_id: string }
        Returns: Database["public"]["Enums"]["league_sheet_status"]
      }
      confirm_store_product_delete: {
        Args: {
          p_actor: string
          p_before: Json
          p_key: string
          p_product_id: string
          p_tool: string
        }
        Returns: Json
      }
      confirm_store_product_images: {
        Args: {
          p_action: string
          p_actor: string
          p_before: Json
          p_change: Json
          p_key: string
          p_product_id: string
        }
        Returns: Json
      }
      confirm_store_product_mutation: {
        Args: {
          p_actor: string
          p_before: Json
          p_key: string
          p_patch: Json
          p_product_id: string
          p_tool: string
        }
        Returns: Json
      }
      confirm_store_variant_packages: {
        Args: {
          p_action: string
          p_actor: string
          p_before: Json
          p_change: Json
          p_key: string
          p_product_id: string
        }
        Returns: Json
      }
      confirm_store_variant_set: {
        Args: {
          p_actor: string
          p_before: Json
          p_clear: boolean
          p_key: string
          p_product_id: string
          p_tool: string
          p_variants: Json
        }
        Returns: Json
      }
      consume_attendance_challenge: {
        Args: {
          _challenge_id: string
          _mode: string
          _nonce: string
          _scanner_geo?: Json
        }
        Returns: Json
      }
      count_session_host_email_batches: {
        Args: { p_session_id: string; p_since: string }
        Returns: number
      }
      count_validated_public_sessions: {
        Args: { _qa_regex: string }
        Returns: number
      }
      create_league_with_lifecycle_audit: {
        Args: {
          p_actor_id: string
          p_city: string
          p_club_id: string
          p_description: string
          p_format: string
          p_name: string
          p_play_format?: string
          p_region: string
          p_slug: string
          p_sport: string
          p_sport_config?: Json
        }
        Returns: Json
      }
      create_league_with_lifecycle_audit_v2: {
        Args: {
          p_actor_id: string
          p_city: string
          p_club_id: string
          p_description: string
          p_format: string
          p_name: string
          p_play_format: string
          p_region: string
          p_review_status: string
          p_slug: string
          p_sport: string
          p_sport_config: Json
        }
        Returns: Json
      }
      create_notification: {
        Args: {
          _body?: string
          _link?: string
          _title: string
          _type: string
          _user_id: string
        }
        Returns: string
      }
      create_order_refund_reversal: {
        Args: { _order_id: string }
        Returns: {
          id: string
          was_created: boolean
        }[]
      }
      create_registration_refund_reversal: {
        Args: { _reg_id: string }
        Returns: {
          id: string
          was_created: boolean
        }[]
      }
      create_season_with_lifecycle_audit: {
        Args: {
          p_actor_id: string
          p_code_of_conduct_md: string
          p_currency: string
          p_ends_at: string
          p_entry_fee_cents: number
          p_league_id: string
          p_max_teams: number
          p_name: string
          p_starts_at: string
          p_status: string
        }
        Returns: Json
      }
      create_session_series: {
        Args: { p_parent_id: string; p_starts: string[] }
        Returns: {
          created_series_index: number
          created_session_id: string
        }[]
      }
      create_session_with_host_participant: {
        Args: {
          _access?: string
          _capacity?: number
          _club_id?: string
          _currency?: string
          _description?: string
          _end_at?: string
          _fee_cents?: number
          _game_template?: string
          _gender?: string
          _include_host?: boolean
          _lat?: number
          _lng?: number
          _min_games_per_team?: number
          _min_skill?: Database["public"]["Enums"]["skill_level"]
          _payment_qr_url?: string
          _payment_qr_verified?: boolean
          _photographer?: boolean
          _play_format?: string
          _recurrence_rule?: string
          _sport_id?: string
          _sport_settings?: Json
          _start_at?: string
          _title: string
          _venue_address?: string
          _venue_name?: string
          _venue_type?: string
          _visibility?: Database["public"]["Enums"]["session_visibility"]
        }
        Returns: {
          access: string
          ai_calls_enabled: boolean
          auto_release_unconfirmed: boolean
          away_club_id: string | null
          capacity: number
          chat_archived_at: string | null
          chat_ended_summary: Json | null
          chat_locked_at: string | null
          chat_read_only: boolean
          chat_status: string
          chat_unlocked_until: string | null
          city: string | null
          club_id: string | null
          country_code: string | null
          created_at: string
          currency: string
          description: string | null
          end_at: string | null
          featured: boolean
          fee_cents: number
          flex_match_id: string | null
          game_template: string | null
          gender: string | null
          geofence_m: number
          golden_source: string | null
          home_club_id: string | null
          host_id: string
          id: string
          include_host: boolean
          is_golden: boolean
          joins_locked: boolean
          lat: number | null
          lng: number | null
          min_confirmed: number | null
          min_games_per_team: number | null
          min_skill: Database["public"]["Enums"]["skill_level"] | null
          mvp_resolved_at: string | null
          mvp_user_id: string | null
          mvp_voting_closes_at: string | null
          parent_session_id: string | null
          payment_qr_url: string | null
          payment_qr_verified: boolean
          payment_verification_enabled: boolean
          photographer: boolean
          pinned_message_id: string | null
          play_format: string | null
          qr_token: string | null
          recap_text: string | null
          recurrence_rule: string | null
          series_index: number | null
          slug: string | null
          slug_updated_at: string | null
          sport_id: string | null
          sport_settings: NonNullable<Json>
          spotlight_expires_at: string | null
          start_at: string
          status: Database["public"]["Enums"]["session_status"]
          title: string
          updated_at: string
          venue_address: string | null
          venue_id: string | null
          venue_name: string | null
          venue_type: string
          visibility: Database["public"]["Enums"]["session_visibility"]
        }
        SetofOptions: {
          from: "*"
          to: "sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_session_with_split_halves: {
        Args: {
          p_data: Json
          p_halves_count: number
          p_segment_minutes_note: number
          p_tiers_cents: Json
        }
        Returns: {
          access: string
          ai_calls_enabled: boolean
          auto_release_unconfirmed: boolean
          away_club_id: string | null
          capacity: number
          chat_archived_at: string | null
          chat_ended_summary: Json | null
          chat_locked_at: string | null
          chat_read_only: boolean
          chat_status: string
          chat_unlocked_until: string | null
          city: string | null
          club_id: string | null
          country_code: string | null
          created_at: string
          currency: string
          description: string | null
          end_at: string | null
          featured: boolean
          fee_cents: number
          flex_match_id: string | null
          game_template: string | null
          gender: string | null
          geofence_m: number
          golden_source: string | null
          home_club_id: string | null
          host_id: string
          id: string
          include_host: boolean
          is_golden: boolean
          joins_locked: boolean
          lat: number | null
          lng: number | null
          min_confirmed: number | null
          min_games_per_team: number | null
          min_skill: Database["public"]["Enums"]["skill_level"] | null
          mvp_resolved_at: string | null
          mvp_user_id: string | null
          mvp_voting_closes_at: string | null
          parent_session_id: string | null
          payment_qr_url: string | null
          payment_qr_verified: boolean
          payment_verification_enabled: boolean
          photographer: boolean
          pinned_message_id: string | null
          play_format: string | null
          qr_token: string | null
          recap_text: string | null
          recurrence_rule: string | null
          series_index: number | null
          slug: string | null
          slug_updated_at: string | null
          sport_id: string | null
          sport_settings: NonNullable<Json>
          spotlight_expires_at: string | null
          start_at: string
          status: Database["public"]["Enums"]["session_status"]
          title: string
          updated_at: string
          venue_address: string | null
          venue_id: string | null
          venue_name: string | null
          venue_type: string
          visibility: Database["public"]["Enums"]["session_visibility"]
        }
        SetofOptions: {
          from: "*"
          to: "sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_session_with_split_halves_attested: {
        Args: {
          p_attestation_id: string
          p_data: Json
          p_halves_count: number
          p_segment_minutes_note: number
          p_tiers_cents: Json
        }
        Returns: {
          access: string
          ai_calls_enabled: boolean
          auto_release_unconfirmed: boolean
          away_club_id: string | null
          capacity: number
          chat_archived_at: string | null
          chat_ended_summary: Json | null
          chat_locked_at: string | null
          chat_read_only: boolean
          chat_status: string
          chat_unlocked_until: string | null
          city: string | null
          club_id: string | null
          country_code: string | null
          created_at: string
          currency: string
          description: string | null
          end_at: string | null
          featured: boolean
          fee_cents: number
          flex_match_id: string | null
          game_template: string | null
          gender: string | null
          geofence_m: number
          golden_source: string | null
          home_club_id: string | null
          host_id: string
          id: string
          include_host: boolean
          is_golden: boolean
          joins_locked: boolean
          lat: number | null
          lng: number | null
          min_confirmed: number | null
          min_games_per_team: number | null
          min_skill: Database["public"]["Enums"]["skill_level"] | null
          mvp_resolved_at: string | null
          mvp_user_id: string | null
          mvp_voting_closes_at: string | null
          parent_session_id: string | null
          payment_qr_url: string | null
          payment_qr_verified: boolean
          payment_verification_enabled: boolean
          photographer: boolean
          pinned_message_id: string | null
          play_format: string | null
          qr_token: string | null
          recap_text: string | null
          recurrence_rule: string | null
          series_index: number | null
          slug: string | null
          slug_updated_at: string | null
          sport_id: string | null
          sport_settings: NonNullable<Json>
          spotlight_expires_at: string | null
          start_at: string
          status: Database["public"]["Enums"]["session_status"]
          title: string
          updated_at: string
          venue_address: string | null
          venue_id: string | null
          venue_name: string | null
          venue_type: string
          visibility: Database["public"]["Enums"]["session_visibility"]
        }
        SetofOptions: {
          from: "*"
          to: "sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_store_checkout_once_v1: {
        Args: {
          p_actor: string
          p_cart: string
          p_cart_items: Json
          p_items: Json
          p_order: Json
          p_quote: Json
          p_quote_hash: string
          p_request_hash: string
          p_request_id: string
          p_request_text: string
          p_secret_hash: string
        }
        Returns: Json
      }
      create_store_checkout_once_v2: {
        Args: {
          p_actor: string
          p_cart: string
          p_cart_items: Json
          p_items: Json
          p_order: Json
          p_quote: Json
          p_quote_hash: string
          p_request_hash: string
          p_request_id: string
          p_request_text: string
          p_secret_hash: string
        }
        Returns: Json
      }
      decide_all_pending_session_access_requests_with_audit: {
        Args: { _decision: string; _session_id: string }
        Returns: Json
      }
      decide_payment_with_ledger: {
        Args: { _decision: string; _payment_id: string; _reason?: string }
        Returns: string
      }
      decide_session_access_request_with_audit: {
        Args: { _decision: string; _request_id: string }
        Returns: Json
      }
      delete_empty_staff_support_thread: {
        Args: { _reason: string; _thread_id: string }
        Returns: boolean
      }
      delete_league_if_unused: {
        Args: { p_actor_id: string; p_league_id: string }
        Returns: Json
      }
      delete_season_if_unused: {
        Args: {
          p_actor_id: string
          p_expected_state?: Json
          p_season_id: string
        }
        Returns: Json
      }
      delete_store_product_if_unordered: {
        Args: { p_actor: string; p_product_id: string }
        Returns: string
      }
      deploy_store_live: {
        Args: { _label: string; _notes?: string }
        Returns: Json
      }
      diagnostics_table_grants: {
        Args: { table_names: string[] }
        Returns: {
          grantee: string
          privilege_type: string
          table_name: string
        }[]
      }
      dispute_league_match_sheet: {
        Args: { _fixture_id: string; _note: string }
        Returns: undefined
      }
      enqueue_notification: {
        Args: {
          _body?: string
          _campaign_id?: string
          _category: Database["public"]["Enums"]["notification_category"]
          _dedup_key?: string
          _link?: string
          _metadata?: Json
          _priority?: number
          _title: string
          _type: string
          _user_id: string
        }
        Returns: Json
      }
      enqueue_season_close_job: {
        Args: { _dedupe_key?: string; _season_id: string }
        Returns: string
      }
      ensure_store_preview_cart: { Args: { _actor: string }; Returns: string }
      expire_club_memberships: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_stale_billing_intents: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_stale_pending_registrations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fanout_club_competition_published: {
        Args: {
          _actor_id: string
          _club_id: string
          _competition_id: string
          _competition_kind: string
          _competition_name: string
        }
        Returns: undefined
      }
      fcm_registration_alert: {
        Args: { _threshold?: number }
        Returns: {
          failure_count: number
          top_code: string
          triggered: boolean
        }[]
      }
      finalize_commerce_quote: {
        Args: { _order_id: string; _quote: Json }
        Returns: Json
      }
      finalize_personalized_commerce_quote: {
        Args: { _order_id: string; _quote: Json }
        Returns: Json
      }
      finish_store_media_upload: {
        Args: {
          p_actor: string
          p_job: string
          p_lease: string
          p_path: string
          p_sha: string
        }
        Returns: {
          actor: string
          alt: string
          archived: boolean
          bytes: number
          created_at: string
          focal_x: number
          focal_y: number
          folder: string
          id: string
          mime: string
          name: string
          path: string
          sha256: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "store_media_assets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      flex_apply_confirmed_result: {
        Args: { _result_id: string }
        Returns: undefined
      }
      flex_glicko_update: {
        Args: {
          _k?: number
          _rating_a: number
          _rating_b: number
          _rd_a: number
          _rd_b: number
          _winner: string
        }
        Returns: Json
      }
      flex_void_match_effects: { Args: { _match_id: string }; Returns: Json }
      free_reward_14d_due_v1: {
        Args: { p_limit?: number }
        Returns: {
          code: string
          cycle: number
          expires_at: string
          grant_id: string
          issued_targets: Json
          percent: number
          user_id: string
        }[]
      }
      free_reward_14d_mark_sent_v1: {
        Args: { p_cycle: number; p_grant: string }
        Returns: boolean
      }
      fulfil_order_entitlement: { Args: { _order_id: string }; Returns: Json }
      fulfil_paid_competition_order: {
        Args: { _actor_id?: string; _order_id: string }
        Returns: Json
      }
      gen_participant_reference: {
        Args: { _session_id: string }
        Returns: string
      }
      geo_distance_m: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number }
        Returns: number
      }
      get_active_membership_tier: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["membership_tier"]
      }
      get_card_referral_count: { Args: { _user_id: string }; Returns: number }
      get_cron_secret: { Args: Record<PropertyKey, never>; Returns: string }
      get_flex_match_qr_token: { Args: { _match_id: string }; Returns: string }
      get_flex_scan_code: { Args: { _match_id: string }; Returns: Json }
      get_mcp_principal: { Args: { _user_id: string }; Returns: Json }
      get_my_chat_inbox_page: {
        Args: { p_after?: string; p_limit?: number }
        Returns: Json
      }
      get_my_chat_unreads: { Args: Record<PropertyKey, never>; Returns: Json }
      get_my_payout_fields: {
        Args: Record<PropertyKey, never>
        Returns: {
          payout_bank_account_last4: string
          payout_bank_name: string
          payout_holder_name: string
        }[]
      }
      get_my_phone: {
        Args: Record<PropertyKey, never>
        Returns: {
          phone: string
          phone_verified_at: string
        }[]
      }
      get_my_profile_sensitive_fields: {
        Args: Record<PropertyKey, never>
        Returns: {
          ai_call_trial_session_id: string
          allow_ai_calls: boolean
          arena_pro_trial_session_id: string
          gender: string
          phone: string
          phone_verified_at: string
        }[]
      }
      get_my_reward_points_balance: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_my_total_xp: { Args: Record<PropertyKey, never>; Returns: number }
      get_nearby_venues_with_sessions: {
        Args: { p_lat: number; p_lng: number; p_radius_km?: number }
        Returns: {
          address: string
          city: string
          distance_km: number
          image_url: string
          indoor: boolean
          lat: number
          lng: number
          name: string
          next_session_at: string
          popularity_score: number
          sessions: Json
          slug: string
          upcoming_session_count: number
          venue_id: string
        }[]
      }
      get_or_create_dm_thread: { Args: { other_user: string }; Returns: string }
      get_payout_bank_account: { Args: { _user_id: string }; Returns: string }
      get_player_no_show_count: { Args: { _user_id: string }; Returns: number }
      get_profile_integrity_report: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_kind: Database["public"]["Enums"]["account_kind"]
          created_at: string
          has_auth_identity: boolean
          profile_id: string
          related_participations: number
          related_sessions: number
          related_support_threads: number
        }[]
      }
      get_public_payment_methods: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_session_by_invite_token: {
        Args: { _token: string }
        Returns: {
          capacity: number
          currency: string
          description: string
          end_at: string
          fee_cents: number
          host_id: string
          id: string
          lat: number
          lng: number
          sport_id: string
          start_at: string
          status: Database["public"]["Enums"]["session_status"]
          title: string
          venue_address: string
          venue_name: string
          visibility: Database["public"]["Enums"]["session_visibility"]
        }[]
      }
      get_session_checkin_code: { Args: { _session_id: string }; Returns: Json }
      get_session_occupancy: {
        Args: { _session_ids: string[] }
        Returns: {
          joined_count: number
          session_id: string
        }[]
      }
      get_session_qr_token: { Args: { _session_id: string }; Returns: string }
      get_session_review_aggregate: {
        Args: { _session_id: string }
        Returns: {
          avg_stars: number
          review_count: number
        }[]
      }
      get_session_split_halves_badges: {
        Args: { p_session_id: string }
        Returns: {
          halves_selected: number
          user_id: string
        }[]
      }
      get_top_card_referrers: {
        Args: { _limit?: number; _window?: string }
        Returns: {
          avatar_url: string
          display_name: string
          rank: number
          referrals: number
          user_id: string
          username: string
        }[]
      }
      get_user_no_show_participant_ids: {
        Args: { _participant_ids: string[] }
        Returns: {
          participant_id: string
        }[]
      }
      get_venue_activity_counts: {
        Args: { _sport_id?: string; _venue_ids: string[] }
        Returns: {
          attendance_count: number
          booking_count: number
          favorite_count: number
          recent_session_count: number
          repeat_host_count: number
          session_count: number
          venue_id: string
        }[]
      }
      golden_session_eligible_attendees: {
        Args: { _session_ids: string[] }
        Returns: {
          attendance_source: string
          session_id: string
          user_id: string
        }[]
      }
      grant_league_staff: {
        Args: {
          p_expires_at?: string
          p_league_id: string
          p_stages: string[]
          p_user_id: string
        }
        Returns: string
      }
      grant_membership_days: {
        Args: {
          _days: number
          _ref: string
          _tier: Database["public"]["Enums"]["membership_tier"]
          _user: string
        }
        Returns: undefined
      }
      grant_monthly_membership_boosts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      grant_product_entitlements_for_order: {
        Args: { _order_id: string }
        Returns: number
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_session_invite: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      health_check_error_tripwire: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      health_daily_capture: {
        Args: { p_bundle_hash?: string; p_day?: string; p_http_status?: number }
        Returns: {
          auth_failures: number | null
          bundle_hash: string | null
          captured_at: string
          day: string
          errors_by_source: NonNullable<Json>
          errors_total: number
          http_status: number | null
          orders: number
          payment_attempts: number
          payments: number
          sessions_cancelled: number
          sessions_created: number
          signins_total: number | null
          signups_completed_onboarding: number
          signups_stalled: number
          signups_total: number
          site_up: boolean | null
        }
        SetofOptions: {
          from: "*"
          to: "health_daily"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      health_uptime_probe: { Args: Record<PropertyKey, never>; Returns: number }
      health_uptime_record: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      hitpay_admin_set_mode: {
        Args: { p_actor: string; p_live_check?: string; p_mode: string }
        Returns: Json
      }
      hitpay_admin_set_secret: {
        Args: { p_actor: string; p_slot: string; p_value: string }
        Returns: Json
      }
      hitpay_admin_settings_view: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      hitpay_config_revision_v1: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      hitpay_confirm_config_v1: {
        Args: {
          p_actor: string
          p_change: Json
          p_live_check?: string
          p_operation_key: string
          p_revision: string
        }
        Returns: Json
      }
      hitpay_runtime_credentials: { Args: { p_mode: string }; Returns: Json }
      hitpay_runtime_mode: { Args: Record<PropertyKey, never>; Returns: string }
      host_check_in_with_player_code: {
        Args: { _code: string; _confirm?: boolean; _session_id: string }
        Returns: Json
      }
      host_confirm_venue_payment: {
        Args: { _session_id: string; _user_id: string }
        Returns: Json
      }
      host_delete_message: { Args: { _message_id: string }; Returns: Json }
      host_end_chat: { Args: { _session_id: string }; Returns: Json }
      host_lock_chat: { Args: { _session_id: string }; Returns: Json }
      host_moderate_participant: {
        Args: {
          _action: string
          _reason?: string
          _session_id: string
          _user_id: string
        }
        Returns: Json
      }
      host_move_lineup_spot: {
        Args: {
          p_actor: string
          p_session_id: string
          p_slot_key: string
          p_team_index: number
          p_user_id: string
        }
        Returns: Json
      }
      host_pin_message: {
        Args: { _message_id: string; _pin?: boolean }
        Returns: Json
      }
      host_revoke_qr: {
        Args: { _session_id: string; _user_id: string }
        Returns: Json
      }
      host_set_lineup_settings: {
        Args: {
          p_enabled: boolean
          p_formation: string
          p_position_limits: Json
          p_session_id: string
          p_team_count: number
          p_teams: Json
        }
        Returns: Json
      }
      host_set_lineup_settings_pre_capacity: {
        Args: {
          p_enabled: boolean
          p_formation: string
          p_position_limits: Json
          p_session_id: string
          p_team_count: number
          p_teams: Json
        }
        Returns: Json
      }
      host_set_lineup_settings_with_capacity: {
        Args: {
          p_capacity: number
          p_enabled: boolean
          p_formation: string
          p_position_limits: Json
          p_session_id: string
          p_team_count: number
          p_teams: Json
        }
        Returns: Json
      }
      host_set_session_whatsapp_link: {
        Args: { p_session_id: string; p_url: string }
        Returns: Json
      }
      host_undo_player_code_checkin: {
        Args: { _participant_id: string }
        Returns: Json
      }
      host_unlock_chat: {
        Args: { _extend_minutes?: number; _session_id: string }
        Returns: Json
      }
      ilwir_r166_emit_public_session_refresh: {
        Args: { _session_id: string }
        Returns: undefined
      }
      inspect_store_media_reference_index: {
        Args: { p_actor: string; p_asset: string }
        Returns: Json
      }
      is_club_admin: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_club_member: {
        Args: { _club_id: string; _user_id: string }
        Returns: boolean
      }
      is_dm_participant: {
        Args: { _thread_id: string; _user_id: string }
        Returns: boolean
      }
      is_flex_season_member: {
        Args: { _season_id: string; _uid: string }
        Returns: boolean
      }
      is_league_staff: {
        Args: { p_league_id: string; p_stage: string }
        Returns: boolean
      }
      is_league_team_captain: {
        Args: { _team_id: string; _user_id: string }
        Returns: boolean
      }
      is_league_team_organizer: {
        Args: { _team_id: string; _user_id: string }
        Returns: boolean
      }
      is_organizer_payout_ready: {
        Args: { _user_id: string }
        Returns: boolean
      }
      is_session_chat_open: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      is_session_co_host: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      is_session_host:
        | { Args: { _session_id: string; _user_id: string }; Returns: boolean }
        | { Args: { p_session: string }; Returns: boolean }
      is_session_participant:
        | { Args: { _session_id: string; _user_id: string }; Returns: boolean }
        | { Args: { p_session: string }; Returns: boolean }
      is_session_unlocked: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      is_staff: { Args: { _uid: string }; Returns: boolean }
      is_store_sandbox_simulation_v1: {
        Args: { _order_id: string }
        Returns: boolean
      }
      is_suspended: { Args: { _uid: string }; Returns: boolean }
      issue_commerce_free_reward_v1: {
        Args: { p_claim: string }
        Returns: undefined
      }
      issue_qr_nonce: {
        Args: { _session_id: string }
        Returns: {
          expires_at: string
          issued_at: string
          nonce: string
        }[]
      }
      issue_store_download_ticket: {
        Args: { p_entitlement: string; p_ticket: string; p_user: string }
        Returns: Json
      }
      issue_store_download_ticket_v2: {
        Args: { p_entitlement: string; p_ticket: string; p_user: string }
        Returns: Json
      }
      join_and_claim_lineup_spot: {
        Args: { p_session_id: string; p_slot_key: string; p_team_index: number }
        Returns: Json
      }
      join_and_claim_split_halves_spot: {
        Args: {
          p_halves_selected: number
          p_session_id: string
          p_slot_key: string
          p_team_index: number
        }
        Returns: Json
      }
      join_session: {
        Args: { _session_id: string }
        Returns: Database["public"]["Enums"]["participant_status"]
      }
      join_session_split_halves: {
        Args: { p_halves_selected: number; p_session_id: string }
        Returns: Database["public"]["Enums"]["participant_status"]
      }
      league_conduct_default_markdown: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      league_conduct_effective_markdown: {
        Args: { p_season_id: string }
        Returns: string
      }
      league_conduct_expected_hash: {
        Args: { p_season_id: string }
        Returns: string
      }
      league_delete_counts: { Args: { p_league_id: string }; Returns: Json }
      league_media_host_allowed: { Args: { p_host: string }; Returns: boolean }
      league_squad_lock_window: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      league_staff_decide_sheet: {
        Args: {
          p_action: string
          p_events: Json
          p_fixture_id: string
          p_reason: string
        }
        Returns: Json
      }
      league_staff_fixture_inputs: {
        Args: { p_season_id: string }
        Returns: Json
      }
      league_staff_fixture_seasons: {
        Args: { p_league_id: string }
        Returns: Json
      }
      league_staff_write_fixtures: {
        Args: {
          p_expected_fixture_version: string
          p_fixtures: Json
          p_replace_played: boolean
          p_season_id: string
        }
        Returns: Json
      }
      les_create_whatsapp_order_v1: {
        Args: {
          _delivery_method: string
          _guest_email: string
          _guest_token: string
          _lines: Json
          _notes: string
          _shipping_address: string
          _shipping_city: string
          _shipping_country: string
          _shipping_name: string
          _shipping_phone: string
          _shipping_postcode: string
        }
        Returns: Json
      }
      les_lookup_guest_order_v1: {
        Args: { _contact: string; _order_ref: string }
        Returns: Json
      }
      list_league_fixture_media_staff: {
        Args: { p_fixture_id: string }
        Returns: {
          created_at: string
          id: string
          kind: string
          label: string
          url: string
        }[]
      }
      list_league_staff_grants: {
        Args: { p_league_id: string }
        Returns: {
          created_at: string
          expires_at: string | null
          granted_by: string
          id: string
          league_id: string
          revoked_at: string | null
          stages: string[]
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "league_staff_grants"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      list_order_license_items: {
        Args: {
          p_caller_user_id?: string
          p_guest_token?: string
          p_order_id: string
        }
        Returns: Json
      }
      list_public_flex_players: {
        Args: { _season_id?: string; _user_id?: string; _user_ids?: string[] }
        Returns: {
          avatar_url: string
          club_id: string
          club_listing_kind: string
          club_logo_url: string
          club_name: string
          display_name: string
          display_tier: string
          division_id: string
          id: string
          joined_at: string
          rating: number
          rating_deviation: number
          season_id: string
          status: string
          user_id: string
        }[]
      }
      list_public_flex_rating_history: {
        Args: { _limit?: number; _user_id: string }
        Returns: {
          computed_at: string
          rating_after: number
          season_id: string
        }[]
      }
      list_public_league_fixture_media: {
        Args: { p_fixture_id: string }
        Returns: {
          kind: string
          label: string
          url: string
        }[]
      }
      list_public_league_teams: {
        Args: { _season_id?: string; _team_ids?: string[] }
        Returns: {
          captain_avatar_url: string
          captain_display_name: string
          captain_display_tier: string
          captain_user_id: string
          club_id: string
          created_at: string
          featured: boolean
          id: string
          name: string
          season_id: string
          status: string
        }[]
      }
      lock_league_fixture_squad: {
        Args: { _fixture_id: string; _team_id: string }
        Returns: string
      }
      log_mvp_suggestion_view: {
        Args: { _candidate_ids: string[]; _session_id: string }
        Returns: undefined
      }
      log_verification_event: {
        Args: {
          _kind: string
          _message?: string
          _metadata?: Json
          _payment_id: string
          _session_id: string
          _severity?: string
        }
        Returns: string
      }
      manage_league_lifecycle: {
        Args: {
          p_action: string
          p_actor_id: string
          p_expected_state?: Json
          p_patch?: Json
          p_reason?: string
          p_target_id: string
          p_target_type: string
        }
        Returns: Json
      }
      mark_intent_provider_absent: {
        Args: { _intent_id: string; _lease_token: string }
        Returns: Json
      }
      mark_notification_opened: {
        Args: { _notification_id: string }
        Returns: undefined
      }
      mcp_confirm_merch_kit_prices: {
        Args: {
          p_actor: string
          p_expected: Json
          p_key: string
          p_prices: Json
          p_product: string
        }
        Returns: Json
      }
      mcp_confirm_shipping_rate: {
        Args: {
          p_actor: string
          p_expected: Json
          p_free_above_cents: number
          p_key: string
          p_rate_cents: number
          p_region: string
        }
        Returns: Json
      }
      membership_assert_admin_mutation_v2: {
        Args: {
          p_tier: Database["public"]["Enums"]["membership_tier"]
          p_user_id: string
        }
        Returns: undefined
      }
      membership_begin_cancel_v2: {
        Args: {
          p_expected_mode?: string
          p_expected_subscription?: string
          p_tier: Database["public"]["Enums"]["membership_tier"]
          p_user_id: string
        }
        Returns: Json
      }
      membership_finalize_cancel_v2: {
        Args: {
          p_mode: string
          p_operation_id: string
          p_subscription_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      membership_intent_abandoned_v1: {
        Args: {
          p_grace?: string
          p_intent: Omit<
            Database["public"]["Tables"]["membership_billing_intents"]["Row"],
            Database["public"]["Tables"]["membership_billing_intents"]["ComputedFields"]
          >
          p_now: string
        }
        Returns: boolean
      }
      membership_paid_return_v2: {
        Args: { p_intent_id: string; p_user_id: string }
        Returns: Json
      }
      membership_provider_subscription_has_membership_v1: {
        Args: {
          p_recurring_id: string
          p_tier: Database["public"]["Enums"]["membership_tier"]
          p_user_id: string
        }
        Returns: boolean
      }
      membership_retire_abandoned_intents_v1: {
        Args: { p_grace?: string; p_limit?: number }
        Returns: Json
      }
      membership_retire_orphaned_provider_subscriptions_v1: {
        Args: { p_grace?: string; p_limit?: number }
        Returns: Json
      }
      membership_tier_currently_entitled_v1: {
        Args: {
          p_now: string
          p_tier: Database["public"]["Enums"]["membership_tier"]
          p_user_id: string
        }
        Returns: boolean
      }
      mint_attendance_challenge: {
        Args: { _session_id: string }
        Returns: {
          challenge_id: string
          expires_at: string
          nonce: string
        }[]
      }
      moderate_article_comment: {
        Args: { _comment_id: string; _reason: string; _status: string }
        Returns: Json
      }
      moderate_session_review: {
        Args: { _reason: string; _review_id: string; _status: string }
        Returns: Json
      }
      mutate_store_preview_cart: {
        Args: {
          _actor: string
          _cart: string
          _item: string
          _quantity: number
        }
        Returns: boolean
      }
      mutate_store_product_media_slot: {
        Args: {
          p_actor: string
          p_asset: string
          p_expected: number
          p_gallery: string
          p_product: string
          p_request: string
          p_slot: string
          p_source: string
          p_variant: string
        }
        Returns: Json
      }
      mutate_store_visual_page: {
        Args: {
          p_action: string
          p_actor: string
          p_document?: Json
          p_expected: number
          p_id: string
          p_kind?: string
          p_publish_at?: string
          p_request_id: string
          p_slug?: string
          p_target_revision?: number
        }
        Returns: Json
      }
      my_billing_history: {
        Args: { _limit?: number }
        Returns: {
          amount_cents: number
          currency: string
          cycle: string
          id: string
          occurred_at: string
          provider: string
          reference: string
          source: string
          status: string
          tier: string
        }[]
      }
      my_league_staff_grants: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          expires_at: string | null
          granted_by: string
          id: string
          league_id: string
          revoked_at: string | null
          stages: string[]
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "league_staff_grants"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      my_membership_gift: {
        Args: Record<PropertyKey, never>
        Returns: {
          expires_at: string
          gifter_display: string
          kind: string
          revoked_at: string
          starts_at: string
          tier: string
        }[]
      }
      omni_append_event_v1: {
        Args: { p_id: string; p_kind: string; p_payload: Json; p_type: string }
        Returns: undefined
      }
      omni_cancel_marketing_email_campaign: {
        Args: { p_actor: string; p_id: string; p_version: string }
        Returns: Json
      }
      omni_create_marketing_email_campaign: {
        Args: {
          p_actor: string
          p_audience: Json
          p_body: string
          p_candidates: string[]
          p_due: string
          p_fingerprint: string
          p_link: string
          p_locale: string
          p_nonce: string
          p_title: string
          p_users: string[]
        }
        Returns: Json
      }
      omni_growth_claim_events: { Args: { p_limit?: number }; Returns: Json }
      omni_growth_dispatch_event: {
        Args: { p_event_id: string; p_lease_token: string }
        Returns: Json
      }
      omni_growth_event_scope_v1: {
        Args: { p_id: string; p_kind: string; p_payload: Json; p_type: string }
        Returns: string
      }
      omni_marketing_email_claim_next: { Args: { p_id: string }; Returns: Json }
      omni_marketing_email_due_campaigns: {
        Args: { p_limit?: number }
        Returns: Json
      }
      omni_marketing_email_eligibility: {
        Args: { now_at: string; uid: string }
        Returns: string
      }
      omni_marketing_email_preview: {
        Args: { p_users: string[] }
        Returns: Json
      }
      omni_marketing_email_settle: {
        Args: {
          p_id: string
          p_outcome: string
          p_provider_id?: string
          p_token: string
          p_user: string
        }
        Returns: Json
      }
      omni_marketing_email_validate_lease: {
        Args: { p_email: string; p_id: string; p_token: string; p_user: string }
        Returns: boolean
      }
      omni_wishlist_alert_begin: {
        Args: { p_id: number; p_token: string; p_user: string }
        Returns: Json
      }
      omni_wishlist_alert_claim: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      omni_wishlist_alert_current: {
        Args: {
          p_event: Omit<
            Database["public"]["Tables"]["wishlist_alert_events"]["Row"],
            Database["public"]["Tables"]["wishlist_alert_events"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      omni_wishlist_alert_health: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      omni_wishlist_alert_retry: {
        Args: { p_id: number; p_token: string }
        Returns: Json
      }
      omni_wishlist_alert_settle: {
        Args: {
          p_id: number
          p_outcome: string
          p_provider_id?: string
          p_token: string
        }
        Returns: Json
      }
      omni_workflow_control: {
        Args: { p_actor: string; p_body: Json; p_op: string }
        Returns: Json
      }
      omni_workflow_control_impl: {
        Args: { p_actor: string; p_body: Json; p_op: string }
        Returns: Json
      }
      omni_workflow_tick: {
        Args: {
          p_events_enabled?: boolean
          p_legacy_events?: boolean
          p_limit?: number
        }
        Returns: Json
      }
      open_or_reuse_support_thread: {
        Args: { _user_id: string }
        Returns: {
          created: boolean
          thread_id: string
        }[]
      }
      permission_denied_breakdown: {
        Args: { _days?: number }
        Returns: {
          code: string
          event_count: number
          intent: string
          last_seen: string
          route: string
          unique_users: number
        }[]
      }
      post_attendance_presence: {
        Args: {
          _accuracy_m: number
          _device_id: string
          _flex_match_id: string
          _lat: number
          _lng: number
          _platform: string
          _session_id: string
        }
        Returns: Json
      }
      post_order_support_message: {
        Args: { _body: string; _order_id: string; _user_id: string }
        Returns: undefined
      }
      process_membership_grace: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      process_scheduled_store_publishes: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      process_session_chat_archives: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      product_image_snapshot: { Args: { p_product_id: string }; Returns: Json }
      product_variant_package_snapshot: {
        Args: { p_product_id: string }
        Returns: Json
      }
      promote_next_waitlist_player: {
        Args: { p_session_id: string }
        Returns: string
      }
      prune_analytics_events: {
        Args: { _batch?: number; _keep_days?: number }
        Returns: number
      }
      prune_client_error_occurrences: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      prune_personal_motivation_errors: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      prune_stale_session_views: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      prune_whatsapp_message_log: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      publish_branding_icon: {
        Args: {
          p_generated_paths: Json
          p_master_icon_path: string
          p_version_hash: string
        }
        Returns: string
      }
      publish_branding_social_asset: {
        Args: {
          p_height: number
          p_mime_type: string
          p_slot: string
          p_storage_path: string
          p_version_hash: string
          p_width: number
        }
        Returns: string
      }
      publish_product_atomic:
        | { Args: { _actor: string; _product_id: string }; Returns: Json }
        | {
            Args: {
              _actor: string
              _configuration_revision: string
              _confirmation: Json
              _effective: Json
              _operation_key: string
              _product_id: string
              _product_revision: string
              _publication_revision: string
            }
            Returns: Json
          }
      publish_store_product_input_draft: {
        Args: {
          _actor_user_id: string
          _expected_revision: string
          _expected_slug: string
          _product_id: string
        }
        Returns: Json
      }
      purge_attendance_presence: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      purge_expired_albums: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      purge_flex_issuer_geo: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      react_to_article: { Args: { _article_id: string }; Returns: boolean }
      read_session_host_email_quota: {
        Args: { p_host_id: string; p_session_id: string }
        Returns: Json
      }
      read_store_visual_page: { Args: { p_slug: string }; Returns: Json }
      realtime_topic_authorized: { Args: { p_topic: string }; Returns: boolean }
      recompute_league_standings: {
        Args: { _season_id: string }
        Returns: undefined
      }
      reconcile_article_product_events: {
        Args: { p_limit?: number }
        Returns: Json
      }
      reconcile_memberships: { Args: { p_limit?: number }; Returns: Json }
      record_card_referral: { Args: { _sharer_handle: string }; Returns: Json }
      record_error_ingest_drop: {
        Args: { _dedupe_key: string; _reason: string }
        Returns: undefined
      }
      record_flex_scan:
        | {
            Args: { _code: string; _geo?: Json; _match_id: string }
            Returns: Json
          }
        | { Args: { _match_id: string; _token: string }; Returns: Json }
      record_hitpay_refund_snapshot: {
        Args: { _cumulative: number; _payment_id: string }
        Returns: Json
      }
      record_honours: {
        Args: {
          _delta: number
          _metadata?: Json
          _reason: string
          _ref_id: string
          _ref_type: string
          _user_id: string
        }
        Returns: string
      }
      record_legal_acceptance: {
        Args: {
          p_device?: string
          p_guidelines_version?: string
          p_ip?: string
          p_language?: string
          p_privacy_version?: string
          p_region?: string
          p_terms_version?: string
        }
        Returns: undefined
      }
      record_payment_refund_event: {
        Args: {
          _action: string
          _amount_cents?: number
          _note?: string
          _payment_id: string
        }
        Returns: string
      }
      record_player_share: {
        Args: {
          _caption?: string
          _caption_source?: string
          _channel: string
          _mood: string
          _session_id: string
        }
        Returns: {
          id: string
          token: string
        }[]
      }
      record_receipt_ocr_result: {
        Args: {
          _claimed_at: string
          _error?: string
          _flags?: Json
          _needs_review?: boolean
          _ocr?: Json
          _payment_id: string
          _status: string
        }
        Returns: boolean
      }
      record_refund_with_ledger: {
        Args: { _amount_cents: number; _note?: string; _payment_id: string }
        Returns: string
      }
      record_share_referral: { Args: { _token: string }; Returns: Json }
      record_store_item_manufacturing: {
        Args: {
          _action: string
          _actor: string
          _item_id: string
          _sellable?: boolean
          _unprinted?: boolean
          _unused?: boolean
        }
        Returns: Json
      }
      record_store_payment_instrument_v1: {
        Args: {
          p_amount: number
          p_charge: string
          p_currency: string
          p_method: string
          p_mode: string
          p_order: string
          p_ref: string
        }
        Returns: boolean
      }
      recover_store_checkout_creation_v1: {
        Args: {
          p_actor: string
          p_quote_hash: string
          p_request_hash: string
          p_request_id: string
          p_secret_hash: string
        }
        Returns: Json
      }
      recover_store_checkout_journey_v1: {
        Args: {
          p_actor: string
          p_quote_hash: string
          p_request_hash: string
          p_request_id: string
          p_secret_hash: string
        }
        Returns: Json
      }
      redeem_discount_code: { Args: { _code_id: string }; Returns: boolean }
      redeem_session_invite: { Args: { _token: string }; Returns: string }
      redeem_store_download_ticket: {
        Args: { p_ticket: string }
        Returns: Json
      }
      refresh_achievement_rarity: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_leaderboards: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_store_best_sellers: {
        Args: {
          _min_products?: number
          _top_percent?: number
          _window_days?: number
        }
        Returns: number
      }
      refresh_venue_signals:
        | { Args: Record<PropertyKey, never>; Returns: number }
        | { Args: { _triggered_by?: string }; Returns: number }
      register_league_team: {
        Args: { _players: string[]; _team: Json }
        Returns: Json
      }
      register_store_checkout_upload_v1: {
        Args: {
          p_actor: string
          p_guest_token: string
          p_mode: string
          p_order_id: string
          p_path: string
          p_revision: number
        }
        Returns: undefined
      }
      release_discount_code: { Args: { _code_id: string }; Returns: undefined }
      release_expired_reservations: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      release_my_lineup_spot: { Args: { p_session_id: string }; Returns: Json }
      release_session_participant_and_promote_waitlist: {
        Args: {
          p_action: string
          p_actor_id: string
          p_rsvp_at: string
          p_session_id: string
          p_user_id: string
        }
        Returns: Json
      }
      release_store_payment_attempt_on_4xx_v1: {
        Args: { _attempt_token: string; _mode: string; _order_id: string }
        Returns: boolean
      }
      remove_article_reaction: {
        Args: { _article_id: string }
        Returns: boolean
      }
      reply_session_review: {
        Args: { _reply: string; _review_id: string }
        Returns: undefined
      }
      report_article_comment: {
        Args: { _comment_id: string; _reason: string }
        Returns: string
      }
      report_client_error: {
        Args: {
          _context?: Json
          _dedupe_key?: string
          _message: string
          _route?: string
          _session_id?: string
          _source: string
          _stack?: string
          _user_agent?: string
        }
        Returns: string
      }
      report_client_occurrence: {
        Args: {
          _browser_instance_hash?: string
          _context?: Json
          _dedupe_key?: string
          _message: string
          _route?: string
          _session_id?: string
          _source: string
          _stack?: string
          _user_agent?: string
        }
        Returns: string
      }
      report_flex_scan_geo: {
        Args: { _lat: number; _lng: number; _match_id: string }
        Returns: Json
      }
      report_session_review: {
        Args: { _reason: string; _review_id: string }
        Returns: string
      }
      request_league_fixture_postponement: {
        Args: { _fixture_id: string; _reason: string }
        Returns: undefined
      }
      request_my_refund: {
        Args: { _payment_id: string; _reason: string }
        Returns: {
          amount_cents: number | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          id: string
          manual_review_status: string
          manual_reviewed_at: string | null
          manual_reviewed_by: string | null
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          receipt_analyzed_at: string | null
          receipt_flags: Json | null
          receipt_hash: string | null
          receipt_ocr: Json | null
          receipt_ocr_error: string | null
          receipt_ocr_started_at: string | null
          receipt_ocr_status: string
          receipt_path: string | null
          receipt_url: string | null
          reference_id: string | null
          refund_amount_cents: number | null
          refund_reason: string | null
          refunded_at: string | null
          rejection_reason: string | null
          session_id: string
          status: Database["public"]["Enums"]["payment_review_status"]
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "participant_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reserve_admin_test_call: {
        Args: {
          _admin_id: string
          _max?: number
          _phone: string
          _voice: string
        }
        Returns: string
      }
      reserve_commerce_quote_stock: {
        Args: { _order_id: string; _quote: Json }
        Returns: undefined
      }
      reserve_order_stock: { Args: { _order_id: string }; Returns: undefined }
      reserve_promo_delivery_slots: {
        Args: {
          p_campaign_id?: string
          p_event_key: string
          p_require_store_drops?: boolean
          p_source: string
          p_user_ids: string[]
        }
        Returns: Json
      }
      reserve_promo_delivery_slots_rows: {
        Args: {
          p_campaign_id?: string
          p_event_key: string
          p_require_store_drops?: boolean
          p_source: string
          p_user_ids: string[]
        }
        Returns: {
          allowed: boolean
          reason: string
          user_id: string
        }[]
      }
      reserve_session_host_email_slot: {
        Args: { p_batch_key: string; p_host_id: string; p_session_id: string }
        Returns: Json
      }
      resolve_attendance_review: {
        Args: { _approve: boolean; _note: string; _proof_id: string }
        Returns: Json
      }
      resolve_commerce_free_reward_scope_snapshot_v1: {
        Args: { p_currency: string; p_selector: Json; p_source: string }
        Returns: Json
      }
      resolve_commerce_free_reward_scope_v1: {
        Args: {
          p_actor: string
          p_currency: string
          p_scope: Json
          p_source: string
        }
        Returns: Json
      }
      resolve_membership_checkout_slot_v2: {
        Args: {
          p_checkout_url: string
          p_intent_id: string
          p_mode: string
          p_subscription_id: string
          p_token: string
          p_user_id: string
        }
        Returns: Json
      }
      resolve_profile_username_alias: {
        Args: { p_alias: string }
        Returns: string
      }
      resolve_provider_creation: {
        Args: {
          _checkout_url?: string
          _intent_id: string
          _lease_token: string
          _outcome: string
          _recurring_id?: string
        }
        Returns: Json
      }
      restock_order_items: { Args: { _order_id: string }; Returns: number }
      restore_album: { Args: { _album_id: string }; Returns: undefined }
      restore_branding_icon: { Args: { p_id: string }; Returns: string }
      restore_branding_social_asset: { Args: { p_id: string }; Returns: string }
      resubmit_my_payment_receipt: {
        Args: {
          _method: Database["public"]["Enums"]["payment_method"]
          _notes?: string
          _receipt_hash?: string
          _receipt_path?: string
          _receipt_url?: string
          _session_id: string
        }
        Returns: {
          amount_cents: number | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          id: string
          manual_review_status: string
          manual_reviewed_at: string | null
          manual_reviewed_by: string | null
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          receipt_analyzed_at: string | null
          receipt_flags: Json | null
          receipt_hash: string | null
          receipt_ocr: Json | null
          receipt_ocr_error: string | null
          receipt_ocr_started_at: string | null
          receipt_ocr_status: string
          receipt_path: string | null
          receipt_url: string | null
          reference_id: string | null
          refund_amount_cents: number | null
          refund_reason: string | null
          refunded_at: string | null
          rejection_reason: string | null
          session_id: string
          status: Database["public"]["Enums"]["payment_review_status"]
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "participant_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      retire_membership_provider_subscription: {
        Args: { _note?: string; _recurring_id: string; _user_id: string }
        Returns: Json
      }
      reveal_product_license_code: {
        Args: {
          p_caller_user_id?: string
          p_entitlement_id: string
          p_guest_token?: string
        }
        Returns: Json
      }
      review_validated_player_counts: {
        Args: { _session_ids: string[] }
        Returns: {
          review_player_count: number
          session_id: string
        }[]
      }
      revoke_league_staff: {
        Args: { p_grant_id: string; p_reason: string }
        Returns: undefined
      }
      revoke_product_entitlements_for_order: {
        Args: { _order_id: string; _reason: string }
        Returns: number
      }
      revoke_session_mvp: { Args: { _award_id: string }; Returns: boolean }
      rollback_store_version: { Args: { _version_id: string }; Returns: Json }
      rollback_store_version_as_staff: {
        Args: { _actor_user_id: string; _version_id: string }
        Returns: Json
      }
      save_store_product_input_draft: {
        Args: {
          _actor_user_id: string
          _draft: Json
          _expected_revision: string
          _expected_slug: string
          _product_id: string
        }
        Returns: string
      }
      season_delete_counts: { Args: { p_season_id: string }; Returns: Json }
      season_mvp_counts: {
        Args: { _season_id: string }
        Returns: {
          candidate_user_id: string
          votes: number
        }[]
      }
      season_playoff_top_n: { Args: { p_season_id: string }; Returns: number }
      send_club_renewal_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_free_reward_14d_loop_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_prayer_companion_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_session_momentum_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_session_player_update_atomic: {
        Args: {
          p_client_request_id: string
          p_message: string
          p_session_id: string
        }
        Returns: Json
      }
      send_weekly_plan_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      session_attendance_leaderboard_facts: {
        Args: Record<PropertyKey, never>
        Returns: {
          attended_at: string
          session_id: string
          user_id: string
        }[]
      }
      session_chat_auto_lock_at: {
        Args: { _session_id: string }
        Returns: string
      }
      session_lineup_player_active: {
        Args: { p_session_id: string; p_user_id: string }
        Returns: boolean
      }
      session_review_tags_are_safe: {
        Args: { _tags: string[] }
        Returns: boolean
      }
      session_review_text_is_safe: { Args: { _text: string }; Returns: boolean }
      set_league_tiebreak_version: {
        Args: { p_season_id: string; p_version: string }
        Returns: undefined
      }
      set_my_badge_pin: {
        Args: { _code: string; _pinned: boolean }
        Returns: boolean
      }
      set_my_marketing_email_consent: {
        Args: { p_opt_in: boolean }
        Returns: undefined
      }
      set_my_player_category_once: {
        Args: { p_category: string }
        Returns: string
      }
      set_payout_bank_account: {
        Args: {
          _account: string
          _bank_name: string
          _holder_name: string
          _user_id: string
        }
        Returns: undefined
      }
      set_session_include_host: {
        Args: {
          p_actor_id: string
          p_include_host: boolean
          p_session_id: string
        }
        Returns: {
          changed: boolean
          seated: boolean
        }[]
      }
      settle_order_refund: { Args: { _key: string }; Returns: Json }
      settle_referral_milestones: {
        Args: { _referee: string }
        Returns: number
      }
      settle_session_mvp_atomic: {
        Args: { _session_id: string; _winner_user_id?: string }
        Returns: {
          award_inserted: boolean
          final_winner_user_id: string
          resolved_at: string
          settled: boolean
        }[]
      }
      settle_share_referral_xp: {
        Args: { _joined_user: string }
        Returns: number
      }
      soft_delete_album: { Args: { _album_id: string }; Returns: undefined }
      spec037_authorize_import_job_draft: {
        Args: {
          _actor_id: string
          _request_id: string
          _source_fingerprint: string
        }
        Returns: boolean
      }
      spec037_claim_import_job: {
        Args: {
          _actor_id: string
          _authorize_draft?: boolean
          _extractor: string
          _request_id: string
          _source_fingerprint: string
          _source_host: string
          _source_kind: string
          _source_provider: string
          _source_url: string
        }
        Returns: {
          attempt_number: number
          claimed: boolean
          existing_draft_id: string
          job_state: string
          retry_after: string
        }[]
      }
      spec037_finish_import_job: {
        Args: {
          _actor_id: string
          _attempt_number: number
          _details: Json
          _draft_id: string
          _error_code: string
          _error_stage: string
          _error_summary: string
          _outcome: string
          _request_id: string
        }
        Returns: string
      }
      split_halves_qr_path_is_locked: {
        Args: { p_path: string }
        Returns: boolean
      }
      staff_add_league_fixture_media: {
        Args: {
          p_fixture_id: string
          p_kind: string
          p_label: string
          p_url: string
        }
        Returns: string
      }
      staff_auth_method_signin_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          last_sign_in_at: string
          provider: string
          recent_identities: number
        }[]
      }
      staff_remove_league_fixture_media: {
        Args: { p_media_id: string; p_reason: string }
        Returns: undefined
      }
      staff_store_overview_totals: { Args: { p_actor: string }; Returns: Json }
      storage_collect_orphans: {
        Args: Record<PropertyKey, never>
        Returns: {
          bucket: string
          path: string
          reason: string
        }[]
      }
      storage_due_for_purge: {
        Args: { _limit?: number }
        Returns: {
          bucket: string
          id: string
          path: string
        }[]
      }
      storage_mark_purged: {
        Args: { _error?: string; _id: string }
        Returns: undefined
      }
      store_checkout_evidence_hash_v1: {
        Args: { p_order_id: string }
        Returns: string
      }
      store_checkout_mode_matches_v1: {
        Args: { p_current: string; p_order_id: string; p_original: string }
        Returns: boolean
      }
      store_checkout_original_evidence_hash_v1: {
        Args: { p_order_id: string; p_original_mode: string }
        Returns: string
      }
      store_confirm_inventory_adjustment_v1: {
        Args: {
          p_actor: string
          p_expected_reserved: number
          p_expected_stock: number
          p_key: string
          p_new_stock: number
          p_product: string
          p_reason: string
          p_variant: string
          p_version: string
        }
        Returns: Json
      }
      store_confirm_stock_location_v1: {
        Args: { p_actor: string; p_key: string; p_request: Json }
        Returns: Json
      }
      store_inputs_match_config: {
        Args: { _config: Json; _values: Json }
        Returns: boolean
      }
      store_inventory_adjustment_snapshot_v1: {
        Args: { p_actor: string; p_variant: string }
        Returns: Json
      }
      store_list_stock_locations_v1: {
        Args: {
          p_actor: string
          p_after_id?: string
          p_include_inactive?: boolean
          p_limit?: number
        }
        Returns: Json
      }
      store_merchandise_sales_snapshot_v1: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      store_payment_reminder_claim_v1: {
        Args: { p_order: string }
        Returns: boolean
      }
      store_payment_reminder_due_v1: {
        Args: { p_limit?: number }
        Returns: {
          currency: string
          guest_email: string
          order_id: string
          pay_url: string
          reservation_expires_at: string
          shipping_name: string
          total_cents: number
          user_id: string
        }[]
      }
      store_payment_reminder_settle_v1: {
        Args: { p_order: string; p_status: string }
        Returns: undefined
      }
      store_public_free_reward_offer_v1: {
        Args: { p_source: string }
        Returns: Json
      }
      store_public_product_metadata: {
        Args: { kind: string; raw: Json }
        Returns: Json
      }
      store_public_product_metadata_by_id: {
        Args: { p_id: string }
        Returns: Json
      }
      store_recent_aov_cents: { Args: { _days?: number }; Returns: number }
      store_recover_stock_location_receipt_v1: {
        Args: { p_actor: string; p_key: string; p_request: Json }
        Returns: Json
      }
      store_stock_location_name_valid_v1: {
        Args: { p_name: string }
        Returns: boolean
      }
      store_stock_location_receipt_valid_v1: {
        Args: {
          p_row: Omit<
            Database["public"]["Tables"]["store_stock_location_operations"]["Row"],
            Database["public"]["Tables"]["store_stock_location_operations"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      store_stock_location_request_valid_v1: {
        Args: { p_value: Json }
        Returns: boolean
      }
      store_stock_location_result_v1: {
        Args: {
          p_already_applied: boolean
          p_row: Omit<
            Database["public"]["Tables"]["store_stock_location_operations"]["Row"],
            Database["public"]["Tables"]["store_stock_location_operations"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      store_stock_location_row_v1: {
        Args: {
          p_row: Omit<
            Database["public"]["Tables"]["store_stock_locations"]["Row"],
            Database["public"]["Tables"]["store_stock_locations"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      store_stock_location_snapshot_v1: {
        Args: { p_actor: string; p_code?: string; p_location_id?: string }
        Returns: Json
      }
      store_stock_location_snapshot_valid_v1: {
        Args: { p_value: Json }
        Returns: boolean
      }
      store_stock_location_staff_v1: {
        Args: { p_actor: string }
        Returns: boolean
      }
      store_suggested_gwp_threshold_cents: {
        Args: { _days?: number }
        Returns: number
      }
      submit_article_comment: {
        Args: { _article_id: string; _body: string }
        Returns: string
      }
      submit_guest_session_review:
        | {
            Args: {
              _consent_public: boolean
              _guest_email_hash: string
              _guest_name: string
              _ip_hash?: string
              _review_text: string
              _session_id: string
              _stars: number
              _tags: string[]
            }
            Returns: string
          }
        | {
            Args: {
              _claim_token_hash: string
              _consent_public: boolean
              _guest_email_hash: string
              _guest_name: string
              _ip_hash: string
              _review_text: string
              _session_id: string
              _stars: number
              _tags: string[]
            }
            Returns: string
          }
      submit_member_session_review: {
        Args: {
          _consent_public: boolean
          _review_text: string
          _session_id: string
          _stars: number
          _tags: string[]
        }
        Returns: string
      }
      submit_session_review:
        | {
            Args: {
              _consent_public: boolean
              _review_text: string
              _session_id: string
              _stars: number
              _tags: string[]
            }
            Returns: string
          }
        | {
            Args: {
              _allow_unverified_member: boolean
              _consent_public: boolean
              _review_text: string
              _session_id: string
              _stars: number
              _tags: string[]
            }
            Returns: string
          }
      submit_store_duitnow_proof_v1: {
        Args: {
          p_actor: string
          p_allow_create: boolean
          p_order_id: string
          p_path: string
          p_quote_hash: string
        }
        Returns: Json
      }
      suggest_mvp_candidates: {
        Args: { _session_id: string }
        Returns: {
          attended_at: string
          avatar_url: string
          display_name: string
          reason: string
          score: number
          user_id: string
        }[]
      }
      support_body_looks_sensitive: {
        Args: { _body: string }
        Returns: boolean
      }
      support_notification_preview: {
        Args: { _audience: string; _body: string }
        Returns: string
      }
      sync_profile_display_tier: {
        Args: { _user_id: string }
        Returns: undefined
      }
      sync_store_checkout_live_mode_v1: {
        Args: { p_actor: string; p_guest_token: string; p_order_id: string }
        Returns: Json
      }
      sync_store_media_reference_row: {
        Args: {
          p_deleted?: boolean
          p_fields: string[]
          p_id: string
          p_revision: number
          p_row: unknown
          p_source: string
        }
        Returns: undefined
      }
      transfer_club_ownership: {
        Args: { _club_id: string; _new_owner: string }
        Returns: undefined
      }
      trial_email_key: { Args: { p_email: string }; Returns: string }
      unpublish_product_atomic: {
        Args: { _actor: string; _product_id: string }
        Returns: Json
      }
      update_session_privacy_with_audit: {
        Args: {
          _club_id: string
          _session_id: string
          _set_club_id: boolean
          _set_visibility: boolean
          _visibility: string
        }
        Returns: Json
      }
      update_session_split_halves: {
        Args: {
          p_halves_count: number
          p_segment_minutes_note: number
          p_session_id: string
          p_tiers_cents: Json
        }
        Returns: boolean
      }
      update_session_split_halves_attested: {
        Args: {
          p_attestation_id: string
          p_halves_count: number
          p_segment_minutes_note: number
          p_session_id: string
          p_tiers_cents: Json
        }
        Returns: boolean
      }
      update_session_sport_settings_with_audit: {
        Args: { _session_id: string; _sport_settings: Json }
        Returns: Json
      }
      update_venue_admin_flags_with_audit: {
        Args: { p_featured: boolean; p_venue_id: string; p_verified: boolean }
        Returns: Json
      }
      user_membership_tier: { Args: { _uid: string }; Returns: string }
      user_validated_session_days: {
        Args: { _user: string }
        Returns: {
          day: string
        }[]
      }
      validate_split_halves_tiers: {
        Args: { p_halves_count: number; p_tiers: Json }
        Returns: boolean
      }
      verification_stats: {
        Args: { _since: string }
        Returns: {
          kind: string
          sessions: number
          severity: string
          total: number
        }[]
      }
      verify_error_pipeline: { Args: { _label: string }; Returns: Json }
      verify_membership_checkout_ready_v2: {
        Args: {
          p_intent_id: string
          p_recurring_billing_id: string
          p_tier: Database["public"]["Enums"]["membership_tier"]
          p_user_id: string
        }
        Returns: boolean
      }
      verify_payout_bank: { Args: { _user_id: string }; Returns: undefined }
      verify_qr_scan: {
        Args: { _nonce: string; _participant_id: string; _session_id: string }
        Returns: Json
      }
      verify_session_qr_token: {
        Args: { _session_id: string; _token: string }
        Returns: boolean
      }
    }
    Enums: {
      account_kind: "real" | "internal" | "test" | "needs_classification"
      album_visibility:
        | "private"
        | "session_only"
        | "club_only"
        | "public"
        | "followers_only"
        | "invite_only"
        | "link_access"
        | "premium_only"
      app_role:
        | "admin"
        | "moderator"
        | "user"
        | "super_admin"
        | "store_manager"
        | "tournament_manager"
      broadcast_status:
        | "draft"
        | "queued"
        | "sending"
        | "sent"
        | "cancelled"
        | "failed"
      chat_kind: "text" | "image" | "voice" | "system" | "video"
      club_role: "owner" | "admin" | "member"
      competition_review_status: "pending_review" | "approved" | "rejected"
      discount_kind: "percent" | "amount" | "xp_redeem" | "free_shipping"
      flex_deuce_format: "itf_standard" | "three_point" | "sudden_death"
      flex_representation_state:
        | "requested"
        | "club_approved"
        | "organizer_approved"
        | "active"
        | "frozen"
        | "rejected"
        | "withdrawn"
      friendship_status: "pending" | "accepted" | "blocked"
      league_fixture_status: "scheduled" | "played" | "postponed" | "void"
      league_match_event_kind:
        | "goal"
        | "own_goal"
        | "assist"
        | "yellow"
        | "red"
        | "substitution"
      league_season_status:
        | "draft"
        | "open"
        | "active"
        | "completed"
        | "archived"
      league_sheet_status:
        | "draft"
        | "pending_confirm"
        | "confirmed"
        | "disputed"
      league_status: "draft" | "open" | "active" | "completed" | "archived"
      league_team_status: "pending_payment" | "confirmed" | "withdrawn"
      membership_provider: "hitpay" | "manual" | "gift"
      membership_status: "active" | "past_due" | "cancelled" | "expired"
      membership_tier: "free" | "plus" | "pro" | "elite"
      mvp_category:
        | "mvp"
        | "leadership"
        | "workrate"
        | "respect"
        | "most_improved"
        | "brotherhood"
      notification_category:
        | "system"
        | "session_reminder"
        | "host_op"
        | "club"
        | "tournament"
        | "mvp"
        | "weather"
        | "admin_broadcast"
        | "promo"
        | "security"
        | "achievement"
        | "support"
      order_status:
        | "pending"
        | "paid"
        | "shipped"
        | "delivered"
        | "cancelled"
        | "refunded"
        | "packed"
        | "pending_review"
        | "failed"
        | "abandoned"
        | "refund_requested"
      organizer_application_status:
        | "pending"
        | "needs_info"
        | "approved"
        | "rejected"
      organizer_payout_status: "pending" | "in_progress" | "paid" | "failed"
      participant_status: "joined" | "waitlist" | "left" | "kicked" | "attended"
      payment_message_kind: "text" | "image" | "system" | "quick_action"
      payment_method: "upload" | "venue"
      payment_provider: "stripe" | "hitpay" | "manual" | "duitnow" | "whatsapp"
      payment_review_status:
        | "pending"
        | "approved"
        | "rejected"
        | "refund_requested"
        | "refunded"
        | "reupload_requested"
      payment_status:
        | "pending"
        | "succeeded"
        | "failed"
        | "refunded"
        | "pending_review"
      prayer_name: "fajr" | "dhuhr" | "asr" | "maghrib" | "isha"
      report_status: "open" | "reviewing" | "resolved" | "dismissed"
      report_target_type:
        | "user"
        | "club"
        | "session"
        | "tournament"
        | "product"
        | "message"
        | "gallery_item"
      session_status: "scheduled" | "live" | "completed" | "cancelled"
      session_visibility: "public" | "private" | "club" | "unlisted"
      skill_level: "beginner" | "intermediate" | "advanced" | "pro"
      store_entity_status: "draft" | "scheduled" | "published" | "archived"
      store_section_kind:
        | "hero_banner"
        | "featured_grid"
        | "drop_teaser"
        | "xp_reward_strip"
        | "countdown"
        | "collection_row"
        | "rich_text"
      tournament_format: "single_elim" | "round_robin"
      tournament_registration_status:
        | "pending_payment"
        | "confirmed"
        | "withdrawn"
        | "refunded"
        | "waitlist"
      tournament_status: "draft" | "open" | "live" | "completed"
      venue_source: "seed" | "host"
      xp_category:
        | "barakah"
        | "brotherhood"
        | "activity"
        | "leadership"
        | "consistency"
      xp_reason:
        | "session_joined"
        | "session_attended"
        | "session_hosted"
        | "mvp"
        | "prayer"
        | "streak_bonus"
        | "manual"
        | "plan_complete"
        | "attendance_scan"
        | "prayer_streak_milestone"
        | "dhikr_session"
        | "barakah_daily"
        | "no_show_avoided"
        | "positive_rating"
        | "club_join"
        | "friend_invite"
        | "punctuality"
        | "club_activity"
        | "goal_logged"
        | "mvp_award"
        | "leadership_award"
        | "workrate_award"
        | "respect_award"
        | "most_improved_award"
        | "brotherhood_award"
        | "player_shared"
        | "share_referral_join"
        | "community_builder_bonus"
        | "weekly_mission"
        | "weekly_milestone"
        | "golden_session"
        | "boost_bonus"
        | "golden_tier_bonus"
        | "flex_honours"
        | "review_submitted"
        | "review_attendance"
        | "prayer_unlog"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_kind: ["real", "internal", "test", "needs_classification"],
      album_visibility: [
        "private",
        "session_only",
        "club_only",
        "public",
        "followers_only",
        "invite_only",
        "link_access",
        "premium_only",
      ],
      app_role: [
        "admin",
        "moderator",
        "user",
        "super_admin",
        "store_manager",
        "tournament_manager",
      ],
      broadcast_status: [
        "draft",
        "queued",
        "sending",
        "sent",
        "cancelled",
        "failed",
      ],
      chat_kind: ["text", "image", "voice", "system", "video"],
      club_role: ["owner", "admin", "member"],
      competition_review_status: ["pending_review", "approved", "rejected"],
      discount_kind: ["percent", "amount", "xp_redeem", "free_shipping"],
      flex_deuce_format: ["itf_standard", "three_point", "sudden_death"],
      flex_representation_state: [
        "requested",
        "club_approved",
        "organizer_approved",
        "active",
        "frozen",
        "rejected",
        "withdrawn",
      ],
      friendship_status: ["pending", "accepted", "blocked"],
      league_fixture_status: ["scheduled", "played", "postponed", "void"],
      league_match_event_kind: [
        "goal",
        "own_goal",
        "assist",
        "yellow",
        "red",
        "substitution",
      ],
      league_season_status: [
        "draft",
        "open",
        "active",
        "completed",
        "archived",
      ],
      league_sheet_status: [
        "draft",
        "pending_confirm",
        "confirmed",
        "disputed",
      ],
      league_status: ["draft", "open", "active", "completed", "archived"],
      league_team_status: ["pending_payment", "confirmed", "withdrawn"],
      membership_provider: ["hitpay", "manual", "gift"],
      membership_status: ["active", "past_due", "cancelled", "expired"],
      membership_tier: ["free", "plus", "pro", "elite"],
      mvp_category: [
        "mvp",
        "leadership",
        "workrate",
        "respect",
        "most_improved",
        "brotherhood",
      ],
      notification_category: [
        "system",
        "session_reminder",
        "host_op",
        "club",
        "tournament",
        "mvp",
        "weather",
        "admin_broadcast",
        "promo",
        "security",
        "achievement",
        "support",
      ],
      order_status: [
        "pending",
        "paid",
        "shipped",
        "delivered",
        "cancelled",
        "refunded",
        "packed",
        "pending_review",
        "failed",
        "abandoned",
        "refund_requested",
      ],
      organizer_application_status: [
        "pending",
        "needs_info",
        "approved",
        "rejected",
      ],
      organizer_payout_status: ["pending", "in_progress", "paid", "failed"],
      participant_status: ["joined", "waitlist", "left", "kicked", "attended"],
      payment_message_kind: ["text", "image", "system", "quick_action"],
      payment_method: ["upload", "venue"],
      payment_provider: ["stripe", "hitpay", "manual", "duitnow", "whatsapp"],
      payment_review_status: [
        "pending",
        "approved",
        "rejected",
        "refund_requested",
        "refunded",
        "reupload_requested",
      ],
      payment_status: [
        "pending",
        "succeeded",
        "failed",
        "refunded",
        "pending_review",
      ],
      prayer_name: ["fajr", "dhuhr", "asr", "maghrib", "isha"],
      report_status: ["open", "reviewing", "resolved", "dismissed"],
      report_target_type: [
        "user",
        "club",
        "session",
        "tournament",
        "product",
        "message",
        "gallery_item",
      ],
      session_status: ["scheduled", "live", "completed", "cancelled"],
      session_visibility: ["public", "private", "club", "unlisted"],
      skill_level: ["beginner", "intermediate", "advanced", "pro"],
      store_entity_status: ["draft", "scheduled", "published", "archived"],
      store_section_kind: [
        "hero_banner",
        "featured_grid",
        "drop_teaser",
        "xp_reward_strip",
        "countdown",
        "collection_row",
        "rich_text",
      ],
      tournament_format: ["single_elim", "round_robin"],
      tournament_registration_status: [
        "pending_payment",
        "confirmed",
        "withdrawn",
        "refunded",
        "waitlist",
      ],
      tournament_status: ["draft", "open", "live", "completed"],
      venue_source: ["seed", "host"],
      xp_category: [
        "barakah",
        "brotherhood",
        "activity",
        "leadership",
        "consistency",
      ],
      xp_reason: [
        "session_joined",
        "session_attended",
        "session_hosted",
        "mvp",
        "prayer",
        "streak_bonus",
        "manual",
        "plan_complete",
        "attendance_scan",
        "prayer_streak_milestone",
        "dhikr_session",
        "barakah_daily",
        "no_show_avoided",
        "positive_rating",
        "club_join",
        "friend_invite",
        "punctuality",
        "club_activity",
        "goal_logged",
        "mvp_award",
        "leadership_award",
        "workrate_award",
        "respect_award",
        "most_improved_award",
        "brotherhood_award",
        "player_shared",
        "share_referral_join",
        "community_builder_bonus",
        "weekly_mission",
        "weekly_milestone",
        "golden_session",
        "boost_bonus",
        "golden_tier_bonus",
        "flex_honours",
        "review_submitted",
        "review_attendance",
        "prayer_unlog",
      ],
    },
  },
} as const

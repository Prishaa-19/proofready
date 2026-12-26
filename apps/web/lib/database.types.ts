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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          actor_type: string
          actor_user_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          event_type: string
          id: string
          metadata: NonNullable<Json>
          request_id: string
          tax_year_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_type: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          request_id?: string
          tax_year_id?: string | null
          user_id: string
        }
        Update: {
          actor_type?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          request_id?: string
          tax_year_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_tax_year_id_user_id_fkey"
            columns: ["tax_year_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tax_years"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "audit_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      declarations: {
        Row: {
          category: string
          confirmed_at: string | null
          created_at: string
          declared_amount_paise: number | null
          monthly_rent_paise: number | null
          salary_paise: number | null
          details: NonNullable<Json>
          evidence_document_ids: string[]
          id: string
          label: string
          landlord_id: string | null
          lender_pan_ciphertext: string | null
          lender_pan_key_version: string | null
          lender_pan_last4: string | null
          period_end: string | null
          period_start: string | null
          revision: number
          status: string
          tax_year_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          confirmed_at?: string | null
          created_at?: string
          declared_amount_paise?: number | null
          monthly_rent_paise?: number | null
          salary_paise?: number | null
          details?: NonNullable<Json>
          evidence_document_ids?: string[]
          id?: string
          label: string
          landlord_id?: string | null
          lender_pan_ciphertext?: string | null
          lender_pan_key_version?: string | null
          lender_pan_last4?: string | null
          period_end?: string | null
          period_start?: string | null
          revision?: number
          status?: string
          tax_year_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          confirmed_at?: string | null
          created_at?: string
          declared_amount_paise?: number | null
          monthly_rent_paise?: number | null
          salary_paise?: number | null
          details?: NonNullable<Json>
          evidence_document_ids?: string[]
          id?: string
          label?: string
          landlord_id?: string | null
          lender_pan_ciphertext?: string | null
          lender_pan_key_version?: string | null
          lender_pan_last4?: string | null
          period_end?: string | null
          period_start?: string | null
          revision?: number
          status?: string
          tax_year_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "declarations_landlord_id_user_id_tax_year_id_fkey"
            columns: ["landlord_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "landlords"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "declarations_tax_year_id_user_id_fkey"
            columns: ["tax_year_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tax_years"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "declarations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          text_envelope: Json | null
          extraction_run_id: string | null
          extraction_completed_at: string | null
          ai_consent: Json | null
          classification_confirmed_at: string | null
          content_digest: string
          created_at: string
          display_name: string
          error_code: string | null
          expires_at: string | null
          extraction_method: string | null
          extraction_model: string | null
          extraction_schema_version: string | null
          file_envelope: NonNullable<Json>
          id: string
          income_period_end: string | null
          income_period_start: string | null
          kind: string
          mime_type: string
          origin: string
          page_count: number | null
          prompt_version: string | null
          revision: number
          size_bytes: number
          status: string
          storage_bucket: string
          storage_path: string
          tax_year_id: string
          updated_at: string
          upload_expires_at: string | null
          uploaded_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          text_envelope?: Json | null
          extraction_run_id?: string | null
          extraction_completed_at?: string | null
          ai_consent?: Json | null
          classification_confirmed_at?: string | null
          content_digest: string
          created_at?: string
          display_name: string
          error_code?: string | null
          expires_at?: string | null
          extraction_method?: string | null
          extraction_model?: string | null
          extraction_schema_version?: string | null
          file_envelope: NonNullable<Json>
          id?: string
          income_period_end?: string | null
          income_period_start?: string | null
          kind: string
          mime_type: string
          origin: string
          page_count?: number | null
          prompt_version?: string | null
          revision?: number
          size_bytes: number
          status?: string
          storage_bucket?: string
          storage_path: string
          tax_year_id: string
          updated_at?: string
          upload_expires_at?: string | null
          uploaded_at?: string | null
          user_id: string
        }
        Update: {
          text_envelope?: Json | null
          extraction_run_id?: string | null
          extraction_completed_at?: string | null
          ai_consent?: Json | null
          classification_confirmed_at?: string | null
          content_digest?: string
          created_at?: string
          display_name?: string
          error_code?: string | null
          expires_at?: string | null
          extraction_method?: string | null
          extraction_model?: string | null
          extraction_schema_version?: string | null
          file_envelope?: NonNullable<Json>
          id?: string
          income_period_end?: string | null
          income_period_start?: string | null
          kind?: string
          mime_type?: string
          origin?: string
          page_count?: number | null
          prompt_version?: string | null
          revision?: number
          size_bytes?: number
          status?: string
          storage_bucket?: string
          storage_path?: string
          tax_year_id?: string
          updated_at?: string
          upload_expires_at?: string | null
          uploaded_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_tax_year_id_user_id_fkey"
            columns: ["tax_year_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tax_years"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "documents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      extracted_fields: {
        Row: {
          confidence: string | null
          confirmed_amount_paise: number | null
          confirmed_at: string | null
          confirmed_by: string | null
          confirmed_value: Json | null
          created_at: string
          declaration_id: string | null
          document_id: string | null
          field_key: string
          id: string
          invalidated_at: string | null
          landlord_id: string | null
          logical_field_id: string
          review_status: string
          revision: number
          source_kind: string
          source_location: Json | null
          source_revision: number
          suggested_amount_paise: number | null
          suggested_value: Json | null
          superseded_at: string | null
          supersedes_id: string | null
          tax_year_id: string
          updated_at: string
          user_id: string
          value_type: string
        }
        ComputedFields: never
        Insert: {
          confidence?: string | null
          confirmed_amount_paise?: number | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          confirmed_value?: Json | null
          created_at?: string
          declaration_id?: string | null
          document_id?: string | null
          field_key: string
          id?: string
          invalidated_at?: string | null
          landlord_id?: string | null
          logical_field_id?: string
          review_status?: string
          revision?: number
          source_kind: string
          source_location?: Json | null
          source_revision: number
          suggested_amount_paise?: number | null
          suggested_value?: Json | null
          superseded_at?: string | null
          supersedes_id?: string | null
          tax_year_id: string
          updated_at?: string
          user_id: string
          value_type: string
        }
        Update: {
          confidence?: string | null
          confirmed_amount_paise?: number | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          confirmed_value?: Json | null
          created_at?: string
          declaration_id?: string | null
          document_id?: string | null
          field_key?: string
          id?: string
          invalidated_at?: string | null
          landlord_id?: string | null
          logical_field_id?: string
          review_status?: string
          revision?: number
          source_kind?: string
          source_location?: Json | null
          source_revision?: number
          suggested_amount_paise?: number | null
          suggested_value?: Json | null
          superseded_at?: string | null
          supersedes_id?: string | null
          tax_year_id?: string
          updated_at?: string
          user_id?: string
          value_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "extracted_fields_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extracted_fields_declaration_id_user_id_tax_year_id_fkey"
            columns: ["declaration_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "declarations"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "extracted_fields_document_id_user_id_tax_year_id_fkey"
            columns: ["document_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "extracted_fields_landlord_id_user_id_tax_year_id_fkey"
            columns: ["landlord_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "landlords"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "extracted_fields_supersedes_id_user_id_tax_year_id_fkey"
            columns: ["supersedes_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "extracted_fields"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "extracted_fields_tax_year_id_user_id_fkey"
            columns: ["tax_year_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tax_years"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "extracted_fields_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      findings: {
        Row: {
          created_at: string
          declaration_id: string | null
          difference_amount_paise: number | null
          document_id: string | null
          evidence_refs: NonNullable<Json>
          fix: string
          id: string
          limit_amount_paise: number | null
          message: string
          observed_amount_paise: number | null
          outcome: string
          rule_id: string
          rule_run_id: string
          severity: string
          source_reference: string
          source_url: string
          subject_key: string
          tax_year_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          declaration_id?: string | null
          difference_amount_paise?: number | null
          document_id?: string | null
          evidence_refs?: NonNullable<Json>
          fix: string
          id?: string
          limit_amount_paise?: number | null
          message: string
          observed_amount_paise?: number | null
          outcome: string
          rule_id: string
          rule_run_id: string
          severity: string
          source_reference: string
          source_url: string
          subject_key: string
          tax_year_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          declaration_id?: string | null
          difference_amount_paise?: number | null
          document_id?: string | null
          evidence_refs?: NonNullable<Json>
          fix?: string
          id?: string
          limit_amount_paise?: number | null
          message?: string
          observed_amount_paise?: number | null
          outcome?: string
          rule_id?: string
          rule_run_id?: string
          severity?: string
          source_reference?: string
          source_url?: string
          subject_key?: string
          tax_year_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "findings_declaration_id_user_id_tax_year_id_fkey"
            columns: ["declaration_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "declarations"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "findings_document_id_user_id_tax_year_id_fkey"
            columns: ["document_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "findings_rule_run_id_user_id_tax_year_id_fkey"
            columns: ["rule_run_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "rule_runs"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "findings_tax_year_id_user_id_fkey"
            columns: ["tax_year_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tax_years"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "findings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      landlords: {
        Row: {
          address: NonNullable<Json>
          created_at: string
          id: string
          name: string
          pan_ciphertext: string | null
          pan_key_version: string | null
          pan_last4: string | null
          relationship: string | null
          revision: number
          tax_year_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: NonNullable<Json>
          created_at?: string
          id?: string
          name: string
          pan_ciphertext?: string | null
          pan_key_version?: string | null
          pan_last4?: string | null
          relationship?: string | null
          revision?: number
          tax_year_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: NonNullable<Json>
          created_at?: string
          id?: string
          name?: string
          pan_ciphertext?: string | null
          pan_key_version?: string | null
          pan_last4?: string | null
          relationship?: string | null
          revision?: number
          tax_year_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "landlords_tax_year_id_user_id_fkey"
            columns: ["tax_year_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tax_years"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "landlords_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_status: string
          created_at: string
          deletion_requested_at: string | null
          display_name: string | null
          email_reminders_enabled: boolean
          id: string
          locale: string
          pan_ciphertext: string | null
          pan_key_version: string | null
          pan_last4: string | null
          purge_after: string | null
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_status?: string
          created_at?: string
          deletion_requested_at?: string | null
          display_name?: string | null
          email_reminders_enabled?: boolean
          id: string
          locale?: string
          pan_ciphertext?: string | null
          pan_key_version?: string | null
          pan_last4?: string | null
          purge_after?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          account_status?: string
          created_at?: string
          deletion_requested_at?: string | null
          display_name?: string | null
          email_reminders_enabled?: boolean
          id?: string
          locale?: string
          pan_ciphertext?: string | null
          pan_key_version?: string | null
          pan_last4?: string | null
          purge_after?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      reconciliations: {
        Row: {
          ais_amount_paise: number | null
          ais_difference_paise: number | null
          certificate_amount_paise: number | null
          comparison_group_id: string
          confirmed_field_ids: string[]
          created_at: string
          document_ids: string[]
          employer_tan: string | null
          id: string
          input_revision: number
          matcher_version: string
          metric: string
          period_end: string
          period_start: string
          statement_amount_paise: number | null
          statement_difference_paise: number | null
          status: string
          tax_year_id: string
          updated_at: string
          user_explanation: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ais_amount_paise?: number | null
          ais_difference_paise?: number | null
          certificate_amount_paise?: number | null
          comparison_group_id?: string
          confirmed_field_ids?: string[]
          created_at?: string
          document_ids?: string[]
          employer_tan?: string | null
          id?: string
          input_revision: number
          matcher_version: string
          metric: string
          period_end: string
          period_start: string
          statement_amount_paise?: number | null
          statement_difference_paise?: number | null
          status: string
          tax_year_id: string
          updated_at?: string
          user_explanation?: string | null
          user_id: string
        }
        Update: {
          ais_amount_paise?: number | null
          ais_difference_paise?: number | null
          certificate_amount_paise?: number | null
          comparison_group_id?: string
          confirmed_field_ids?: string[]
          created_at?: string
          document_ids?: string[]
          employer_tan?: string | null
          id?: string
          input_revision?: number
          matcher_version?: string
          metric?: string
          period_end?: string
          period_start?: string
          statement_amount_paise?: number | null
          statement_difference_paise?: number | null
          status?: string
          tax_year_id?: string
          updated_at?: string
          user_explanation?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reconciliations_tax_year_id_user_id_fkey"
            columns: ["tax_year_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tax_years"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "reconciliations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reminders: {
        Row: {
          attempt_count: number
          cancelled_at: string | null
          channel: string
          consented_at: string | null
          created_at: string
          declaration_id: string | null
          delivery_key: string
          error_code: string | null
          finding_id: string | null
          ics_sequence: number
          ics_uid: string | null
          id: string
          scheduled_at: string
          sent_at: string | null
          status: string
          tax_year_id: string
          timezone: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          cancelled_at?: string | null
          channel: string
          consented_at?: string | null
          created_at?: string
          declaration_id?: string | null
          delivery_key: string
          error_code?: string | null
          finding_id?: string | null
          ics_sequence?: number
          ics_uid?: string | null
          id?: string
          scheduled_at: string
          sent_at?: string | null
          status?: string
          tax_year_id: string
          timezone?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempt_count?: number
          cancelled_at?: string | null
          channel?: string
          consented_at?: string | null
          created_at?: string
          declaration_id?: string | null
          delivery_key?: string
          error_code?: string | null
          finding_id?: string | null
          ics_sequence?: number
          ics_uid?: string | null
          id?: string
          scheduled_at?: string
          sent_at?: string | null
          status?: string
          tax_year_id?: string
          timezone?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_declaration_id_user_id_tax_year_id_fkey"
            columns: ["declaration_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "declarations"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "reminders_finding_id_user_id_tax_year_id_fkey"
            columns: ["finding_id", "user_id", "tax_year_id"]
            isOneToOne: false
            referencedRelation: "findings"
            referencedColumns: ["id", "user_id", "tax_year_id"]
          },
          {
            foreignKeyName: "reminders_tax_year_id_user_id_fkey"
            columns: ["tax_year_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tax_years"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "reminders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rule_runs: {
        Row: {
          report_cards: Json
          confirmed_field_refs: NonNullable<Json>
          created_at: string
          engine_version: string
          error_code: string | null
          finished_at: string | null
          id: string
          idempotency_key: string
          input_revision: number
          regime: string
          ruleset_digest: string
          ruleset_version: string
          started_at: string | null
          status: string
          tax_year_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          report_cards?: Json
          confirmed_field_refs?: NonNullable<Json>
          created_at?: string
          engine_version: string
          error_code?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key: string
          input_revision: number
          regime: string
          ruleset_digest: string
          ruleset_version: string
          started_at?: string | null
          status?: string
          tax_year_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          report_cards?: Json
          confirmed_field_refs?: NonNullable<Json>
          created_at?: string
          engine_version?: string
          error_code?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key?: string
          input_revision?: number
          regime?: string
          ruleset_digest?: string
          ruleset_version?: string
          started_at?: string | null
          status?: string
          tax_year_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rule_runs_tax_year_id_user_id_fkey"
            columns: ["tax_year_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tax_years"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "rule_runs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_years: {
        Row: {
          content_revision: number
          created_at: string
          deadline_timezone: string | null
          ends_on: string
          id: string
          label: string
          regime: string
          regime_confirmed_at: string | null
          regime_revision: number
          ruleset_version: string
          starts_on: string
          submission_deadline_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content_revision?: number
          created_at?: string
          deadline_timezone?: string | null
          ends_on: string
          id?: string
          label: string
          regime: string
          regime_confirmed_at?: string | null
          regime_revision?: number
          ruleset_version: string
          starts_on: string
          submission_deadline_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          content_revision?: number
          created_at?: string
          deadline_timezone?: string | null
          ends_on?: string
          id?: string
          label?: string
          regime?: string
          regime_confirmed_at?: string | null
          regime_revision?: number
          ruleset_version?: string
          starts_on?: string
          submission_deadline_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tax_years_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      confirm_report_fact: { Args: { p_declaration: string; p_revision: number; p_key: string; p_type: string; p_value: Json; p_amount: number | null }; Returns: string }
      save_gap_report: { Args: { p_year: string; p_revision: number; p_version: string; p_digest: string; p_refs: Json; p_cards: Json; p_findings: Json }; Returns: string }
      revoke_document_ai: { Args: { p_document_id: string }; Returns: boolean }
      begin_document_extraction: {
        Args: { p_document_id: string; p_revision: number; p_digest: string; p_ai: boolean }
        Returns: string
      }
      finish_document_extraction: {
        Args: { p_document_id: string; p_revision: number; p_run: string; p_fields: Json; p_text: Json; p_method: string; p_model: string | null; p_pages: number }
        Returns: boolean
      }
      confirm_document_field: {
        Args: { p_field_id: string; p_revision: number; p_value: Json; p_amount: number | null; p_keep: boolean }
        Returns: string
      }
      complete_onboarding: {
        Args: { selected_regime: string; selected_year?: string }
        Returns: string
      }
      consume_magic_link_budget: {
        Args: { email_digest: string; ip_digest: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const

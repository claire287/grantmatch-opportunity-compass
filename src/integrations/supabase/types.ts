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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      team_settings: {
        Row: {
          id: number
          weights: Json
          caps: Json
          kiron_terms: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          weights?: Json
          caps?: Json
          kiron_terms?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          weights?: Json
          caps?: Json
          kiron_terms?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      team_profiles: {
        Row: {
          id: string
          label: string
          missions: string[]
          keywords: string[]
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          label: string
          missions?: string[]
          keywords?: string[]
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          label?: string
          missions?: string[]
          keywords?: string[]
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      team_documents: {
        Row: {
          id: string
          kind: string
          title: string
          file_name: string
          storage_path: string | null
          text: string
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          kind: string
          title: string
          file_name: string
          storage_path?: string | null
          text?: string
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          kind?: string
          title?: string
          file_name?: string
          storage_path?: string | null
          text?: string
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      team_grants: {
        Row: {
          id: string
          name: string
          funder: string
          programme: string | null
          region: string
          missions: string[]
          type: string
          amount: number
          amount_known: boolean
          currency: string
          status: string
          opens_on: string | null
          deadline: string | null
          url: string
          eligibility: string
          description: string
          document_id: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          name: string
          funder: string
          programme?: string | null
          region?: string
          missions?: string[]
          type?: string
          amount?: number
          amount_known?: boolean
          currency?: string
          status?: string
          opens_on?: string | null
          deadline?: string | null
          url?: string
          eligibility?: string
          description?: string
          document_id?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          funder?: string
          programme?: string | null
          region?: string
          missions?: string[]
          type?: string
          amount?: number
          amount_known?: boolean
          currency?: string
          status?: string
          opens_on?: string | null
          deadline?: string | null
          url?: string
          eligibility?: string
          description?: string
          document_id?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      team_applications: {
        Row: {
          id: string
          grant_id: string
          grant_name: string
          grant_snapshot: Json
          doc_type: string
          instructions: string
          draft: string
          context: string
          language: string
          tone: string
          result: string
          status: string
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          grant_id: string
          grant_name: string
          grant_snapshot?: Json
          doc_type: string
          instructions?: string
          draft?: string
          context?: string
          language?: string
          tone?: string
          result?: string
          status?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          grant_id?: string
          grant_name?: string
          grant_snapshot?: Json
          doc_type?: string
          instructions?: string
          draft?: string
          context?: string
          language?: string
          tone?: string
          result?: string
          status?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      opportunities: {
        Row: {
          id: string
          source: string
          name: string
          funder: string
          programme: string | null
          region: string
          missions: string[]
          type: string
          amount: number
          amount_known: boolean
          currency: string
          status: string
          opens_on: string | null
          opening_estimated: boolean
          deadline: string | null
          url: string
          eligibility: string
          description: string
          change_key: string | null
          detail_fetched_at: string | null
          kiron_eligibility: string | null
          kiron_eligibility_reason: string | null
          first_seen_at: string
          last_seen_at: string
          updated_at: string
          fts: unknown
        }
        Insert: {
          id: string
          source: string
          name: string
          funder: string
          programme?: string | null
          region: string
          missions?: string[]
          type: string
          amount?: number
          amount_known?: boolean
          currency: string
          status: string
          opens_on?: string | null
          opening_estimated?: boolean
          deadline?: string | null
          url: string
          eligibility?: string
          description?: string
          change_key?: string | null
          detail_fetched_at?: string | null
          kiron_eligibility?: string | null
          kiron_eligibility_reason?: string | null
          first_seen_at?: string
          last_seen_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          source?: string
          name?: string
          funder?: string
          programme?: string | null
          region?: string
          missions?: string[]
          type?: string
          amount?: number
          amount_known?: boolean
          currency?: string
          status?: string
          opens_on?: string | null
          opening_estimated?: boolean
          deadline?: string | null
          url?: string
          eligibility?: string
          description?: string
          change_key?: string | null
          detail_fetched_at?: string | null
          kiron_eligibility?: string | null
          kiron_eligibility_reason?: string | null
          first_seen_at?: string
          last_seen_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      source_status: {
        Row: {
          source: string
          label: string
          refreshed_at: string | null
          item_count: number
          last_error: string | null
          lease_until: string | null
        }
        Insert: {
          source: string
          label: string
          refreshed_at?: string | null
          item_count?: number
          last_error?: string | null
          lease_until?: string | null
        }
        Update: {
          source?: string
          label?: string
          refreshed_at?: string | null
          item_count?: number
          last_error?: string | null
          lease_until?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acquire_source_refresh: {
        Args: { source_name: string; min_interval_minutes?: number }
        Returns: boolean
      }
      prefix_tsquery: { Args: { q: string }; Returns: unknown }
      search_opportunities: {
        Args: {
          q?: string
          regions?: string[] | null
          missions?: string[] | null
          types?: string[] | null
          statuses?: string[] | null
          sources?: string[] | null
          min_eur?: number
          prefer_missions?: string[]
          max_rows?: number
          eligibility_levels?: string[] | null
        }
        Returns: Json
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

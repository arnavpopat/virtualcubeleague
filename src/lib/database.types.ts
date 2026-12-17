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
      billing: {
        Row: {
          current_period_end: string | null
          status: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          current_period_end?: string | null
          status?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          current_period_end?: string | null
          status?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "billing_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "billing_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "billing_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      challenges: {
        Row: {
          code: string
          created_at: string
          creator: string
          expires_at: string
          id: string
          puzzle: Database["public"]["Enums"]["puzzle_t"]
          scramble: string
          source_solve_id: string
        }
        Insert: {
          code: string
          created_at?: string
          creator: string
          expires_at?: string
          id?: string
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          scramble: string
          source_solve_id: string
        }
        Update: {
          code?: string
          created_at?: string
          creator?: string
          expires_at?: string
          id?: string
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          scramble?: string
          source_solve_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "challenges_creator_fkey"
            columns: ["creator"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "challenges_creator_fkey"
            columns: ["creator"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "challenges_creator_fkey"
            columns: ["creator"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "challenges_creator_fkey"
            columns: ["creator"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenges_source_solve_id_fkey"
            columns: ["source_solve_id"]
            isOneToOne: false
            referencedRelation: "solves"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_events: {
        Row: {
          day: string
          ends_at: string
          id: string
          kind: Database["public"]["Enums"]["daily_kind"]
          number: number
          puzzle: Database["public"]["Enums"]["puzzle_t"]
          scrambles: string[]
          starts_at: string
        }
        Insert: {
          day: string
          ends_at: string
          id?: string
          kind: Database["public"]["Enums"]["daily_kind"]
          number: number
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          scrambles: string[]
          starts_at: string
        }
        Update: {
          day?: string
          ends_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["daily_kind"]
          number?: number
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          scrambles?: string[]
          starts_at?: string
        }
        Relationships: []
      }
      daily_removals: {
        Row: {
          created_at: string
          event_id: string
          reason: string | null
          removed_by: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          reason?: string | null
          removed_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          reason?: string | null
          removed_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_removals_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "daily_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_removals_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "daily_removals_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "daily_removals_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "daily_removals_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_removals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "daily_removals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "daily_removals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "daily_removals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          claimed_at: string | null
          created_at: string
          ghost_rating: number | null
          ghost_rd: number | null
          ghost_solve_id: string | null
          id: string
          player_a: string
          player_b: string | null
          puzzle: Database["public"]["Enums"]["puzzle_t"]
          rating_a: number
          rating_b: number | null
          resolved_at: string | null
          resolved_vs_ghost: boolean
          scramble: string
          status: Database["public"]["Enums"]["match_status"]
          winner: string | null
        }
        Insert: {
          claimed_at?: string | null
          created_at?: string
          ghost_rating?: number | null
          ghost_rd?: number | null
          ghost_solve_id?: string | null
          id?: string
          player_a: string
          player_b?: string | null
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          rating_a: number
          rating_b?: number | null
          resolved_at?: string | null
          resolved_vs_ghost?: boolean
          scramble: string
          status?: Database["public"]["Enums"]["match_status"]
          winner?: string | null
        }
        Update: {
          claimed_at?: string | null
          created_at?: string
          ghost_rating?: number | null
          ghost_rd?: number | null
          ghost_solve_id?: string | null
          id?: string
          player_a?: string
          player_b?: string | null
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          rating_a?: number
          rating_b?: number | null
          resolved_at?: string | null
          resolved_vs_ghost?: boolean
          scramble?: string
          status?: Database["public"]["Enums"]["match_status"]
          winner?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_ghost_solve_id_fkey"
            columns: ["ghost_solve_id"]
            isOneToOne: false
            referencedRelation: "solves"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      participants: {
        Row: {
          attempt_idx: number | null
          challenge_id: string | null
          daily_event_id: string | null
          deadline_at: string
          finished_at: string | null
          id: string
          match_id: string | null
          room_round_id: string | null
          started_at: string
          user_id: string
        }
        Insert: {
          attempt_idx?: number | null
          challenge_id?: string | null
          daily_event_id?: string | null
          deadline_at?: string
          finished_at?: string | null
          id?: string
          match_id?: string | null
          room_round_id?: string | null
          started_at?: string
          user_id: string
        }
        Update: {
          attempt_idx?: number | null
          challenge_id?: string | null
          daily_event_id?: string | null
          deadline_at?: string
          finished_at?: string | null
          id?: string
          match_id?: string | null
          room_round_id?: string | null
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "participants_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participants_daily_event_id_fkey"
            columns: ["daily_event_id"]
            isOneToOne: false
            referencedRelation: "daily_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participants_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participants_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "my_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participants_room_round_id_fkey"
            columns: ["room_round_id"]
            isOneToOne: false
            referencedRelation: "room_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          best_single_ms: number | null
          created_at: string
          draws: number
          id: string
          is_admin: boolean
          is_guest: boolean
          keymap: Json | null
          losses: number
          premium_until: string | null
          rating: number
          rating_updated_at: string | null
          rd: number
          settings: Json
          username: string | null
          volatility: number
          wins: number
        }
        Insert: {
          best_single_ms?: number | null
          created_at?: string
          draws?: number
          id: string
          is_admin?: boolean
          is_guest?: boolean
          keymap?: Json | null
          losses?: number
          premium_until?: string | null
          rating?: number
          rating_updated_at?: string | null
          rd?: number
          settings?: Json
          username?: string | null
          volatility?: number
          wins?: number
        }
        Update: {
          best_single_ms?: number | null
          created_at?: string
          draws?: number
          id?: string
          is_admin?: boolean
          is_guest?: boolean
          keymap?: Json | null
          losses?: number
          premium_until?: string | null
          rating?: number
          rating_updated_at?: string | null
          rd?: number
          settings?: Json
          username?: string | null
          volatility?: number
          wins?: number
        }
        Relationships: []
      }
      rating_history: {
        Row: {
          created_at: string
          id: number
          match_id: string | null
          outcome: Database["public"]["Enums"]["outcome_t"] | null
          rating_after: number
          rating_before: number
          rd_after: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: number
          match_id?: string | null
          outcome?: Database["public"]["Enums"]["outcome_t"] | null
          rating_after: number
          rating_before: number
          rd_after: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: number
          match_id?: string | null
          outcome?: Database["public"]["Enums"]["outcome_t"] | null
          rating_after?: number
          rating_before?: number
          rd_after?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rating_history_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rating_history_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "my_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rating_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "rating_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "rating_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "rating_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      room_players: {
        Row: {
          joined_at: string
          last_seen_at: string
          ready: boolean
          room_id: string
          user_id: string
        }
        Insert: {
          joined_at?: string
          last_seen_at?: string
          ready?: boolean
          room_id: string
          user_id: string
        }
        Update: {
          joined_at?: string
          last_seen_at?: string
          ready?: boolean
          room_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_players_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_players_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "room_players_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "room_players_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "room_players_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      room_rounds: {
        Row: {
          id: string
          resolved_at: string | null
          room_id: string
          round_no: number
          scramble: string
          starts_at: string
          winner: string | null
        }
        Insert: {
          id?: string
          resolved_at?: string | null
          room_id: string
          round_no: number
          scramble: string
          starts_at: string
          winner?: string | null
        }
        Update: {
          id?: string
          resolved_at?: string | null
          room_id?: string
          round_no?: number
          scramble?: string
          starts_at?: string
          winner?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "room_rounds_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_rounds_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "room_rounds_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "room_rounds_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "room_rounds_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          code: string
          created_at: string
          format: Database["public"]["Enums"]["room_format"]
          host: string
          id: string
          last_activity_at: string
          max_players: number
          puzzle: Database["public"]["Enums"]["puzzle_t"]
          rematch_code: string | null
          status: Database["public"]["Enums"]["room_status"]
        }
        Insert: {
          code: string
          created_at?: string
          format?: Database["public"]["Enums"]["room_format"]
          host: string
          id?: string
          last_activity_at?: string
          max_players?: number
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          rematch_code?: string | null
          status?: Database["public"]["Enums"]["room_status"]
        }
        Update: {
          code?: string
          created_at?: string
          format?: Database["public"]["Enums"]["room_format"]
          host?: string
          id?: string
          last_activity_at?: string
          max_players?: number
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          rematch_code?: string | null
          status?: Database["public"]["Enums"]["room_status"]
        }
        Relationships: [
          {
            foreignKeyName: "rooms_host_fkey"
            columns: ["host"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "rooms_host_fkey"
            columns: ["host"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "rooms_host_fkey"
            columns: ["host"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "rooms_host_fkey"
            columns: ["host"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      scrambles: {
        Row: {
          created_at: string
          id: number
          puzzle: Database["public"]["Enums"]["puzzle_t"]
          scramble: string
          used: boolean
        }
        Insert: {
          created_at?: string
          id?: number
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          scramble: string
          used?: boolean
        }
        Update: {
          created_at?: string
          id?: number
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          scramble?: string
          used?: boolean
        }
        Relationships: []
      }
      solve_analysis: {
        Row: {
          created_at: string
          cross_face: number | null
          cross_ms: number | null
          f2l_ms: number | null
          method: string
          oll_case: string | null
          oll_ms: number | null
          pll_case: string | null
          pll_ms: number | null
          solve_id: string
          stages: Json
          user_id: string
        }
        Insert: {
          created_at?: string
          cross_face?: number | null
          cross_ms?: number | null
          f2l_ms?: number | null
          method: string
          oll_case?: string | null
          oll_ms?: number | null
          pll_case?: string | null
          pll_ms?: number | null
          solve_id: string
          stages?: Json
          user_id: string
        }
        Update: {
          created_at?: string
          cross_face?: number | null
          cross_ms?: number | null
          f2l_ms?: number | null
          method?: string
          oll_case?: string | null
          oll_ms?: number | null
          pll_case?: string | null
          pll_ms?: number | null
          solve_id?: string
          stages?: Json
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "solve_analysis_solve_id_fkey"
            columns: ["solve_id"]
            isOneToOne: true
            referencedRelation: "solves"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solve_analysis_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "solve_analysis_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "solve_analysis_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "solve_analysis_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      solve_reviews: {
        Row: {
          created_at: string
          reviewed_by: string | null
          solve_id: string
          verdict: string
        }
        Insert: {
          created_at?: string
          reviewed_by?: string | null
          solve_id: string
          verdict: string
        }
        Update: {
          created_at?: string
          reviewed_by?: string | null
          solve_id?: string
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "solve_reviews_solve_id_fkey"
            columns: ["solve_id"]
            isOneToOne: true
            referencedRelation: "solves"
            referencedColumns: ["id"]
          },
        ]
      }
      solves: {
        Row: {
          attempt_idx: number | null
          challenge_id: string | null
          created_at: string
          daily_event_id: string | null
          dnf: boolean
          flags: string[]
          htm: number
          id: string
          inspection_ms: number | null
          match_id: string | null
          mode: string
          moves: Json
          participant_id: string | null
          puzzle: Database["public"]["Enums"]["puzzle_t"]
          qtm: number
          room_round_id: string | null
          scramble: string
          time_ms: number | null
          tps: number | null
          user_id: string
        }
        Insert: {
          attempt_idx?: number | null
          challenge_id?: string | null
          created_at?: string
          daily_event_id?: string | null
          dnf?: boolean
          flags?: string[]
          htm?: number
          id?: string
          inspection_ms?: number | null
          match_id?: string | null
          mode: string
          moves?: Json
          participant_id?: string | null
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          qtm?: number
          room_round_id?: string | null
          scramble: string
          time_ms?: number | null
          tps?: number | null
          user_id: string
        }
        Update: {
          attempt_idx?: number | null
          challenge_id?: string | null
          created_at?: string
          daily_event_id?: string | null
          dnf?: boolean
          flags?: string[]
          htm?: number
          id?: string
          inspection_ms?: number | null
          match_id?: string | null
          mode?: string
          moves?: Json
          participant_id?: string | null
          puzzle?: Database["public"]["Enums"]["puzzle_t"]
          qtm?: number
          room_round_id?: string | null
          scramble?: string
          time_ms?: number | null
          tps?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "solves_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solves_daily_event_id_fkey"
            columns: ["daily_event_id"]
            isOneToOne: false
            referencedRelation: "daily_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solves_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solves_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "my_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solves_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: true
            referencedRelation: "my_matches"
            referencedColumns: ["my_participant_id"]
          },
          {
            foreignKeyName: "solves_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: true
            referencedRelation: "participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solves_room_round_id_fkey"
            columns: ["room_round_id"]
            isOneToOne: false
            referencedRelation: "room_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solves_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "solves_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "solves_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "solves_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trainer_attempts: {
        Row: {
          case_id: string
          case_set: string
          created_at: string
          id: number
          moves: number
          optimal: number | null
          success: boolean
          time_ms: number
          user_id: string
        }
        Insert: {
          case_id: string
          case_set: string
          created_at?: string
          id?: number
          moves: number
          optimal?: number | null
          success?: boolean
          time_ms: number
          user_id: string
        }
        Update: {
          case_id?: string
          case_set?: string
          created_at?: string
          id?: number
          moves?: number
          optimal?: number | null
          success?: boolean
          time_ms?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainer_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "trainer_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "trainer_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "trainer_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trainer_case_prefs: {
        Row: {
          alg: string | null
          case_id: string
          case_set: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          alg?: string | null
          case_id: string
          case_set: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          alg?: string | null
          case_id?: string
          case_set?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainer_case_prefs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "trainer_case_prefs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "trainer_case_prefs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "trainer_case_prefs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      leaderboard_all_time: {
        Row: {
          best_single_ms: number | null
          draws: number | null
          losses: number | null
          rating: number | null
          rd: number | null
          supporter: boolean | null
          user_id: string | null
          username: string | null
          wins: number | null
        }
        Relationships: []
      }
      leaderboard_fastest: {
        Row: {
          best_ms: number | null
          solves: number | null
          supporter: boolean | null
          user_id: string | null
          username: string | null
        }
        Relationships: []
      }
      leaderboard_weekly: {
        Row: {
          gain: number | null
          games: number | null
          rating: number | null
          rd: number | null
          supporter: boolean | null
          user_id: string | null
          username: string | null
        }
        Relationships: []
      }
      my_matches: {
        Row: {
          claimed_at: string | null
          created_at: string | null
          ghost_rating: number | null
          ghost_solve_id: string | null
          id: string | null
          my_finished_at: string | null
          my_participant_id: string | null
          my_started_at: string | null
          player_a: string | null
          player_b: string | null
          puzzle: Database["public"]["Enums"]["puzzle_t"] | null
          rating_a: number | null
          rating_b: number | null
          resolved_at: string | null
          resolved_vs_ghost: boolean | null
          status: Database["public"]["Enums"]["match_status"] | null
          winner: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_ghost_solve_id_fkey"
            columns: ["ghost_solve_id"]
            isOneToOne: false
            referencedRelation: "solves"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "matches_winner_fkey"
            columns: ["winner"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trainer_case_stats: {
        Row: {
          attempts: number | null
          best_ms: number | null
          case_id: string | null
          case_set: string | null
          fail_rate: number | null
          last_at: string | null
          mean_ms: number | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trainer_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_all_time"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "trainer_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_fastest"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "trainer_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "leaderboard_weekly"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "trainer_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      admin_review_solve: {
        Args: { p_admin: string; p_solve: string; p_verdict: string | null }
        Returns: undefined
      }
      analysis_backlog: {
        Args: { p_limit: number }
        Returns: {
          id: string
          moves: Json
          scramble: string
          user_id: string
        }[]
      }
      analysis_teaser: {
        Args: never
        Returns: {
          analyzed_solves: number
          premium: boolean
        }[]
      }
      billing_sync: {
        Args: {
          p_customer: string
          p_period_end: string
          p_status: string
          p_subscription: string
          p_user: string
        }
        Returns: string
      }
      can_see_challenge: { Args: { p_challenge: string }; Returns: boolean }
      challenge_create: { Args: { p_solve: string }; Returns: string }
      challenge_info: {
        Args: { p_code: string }
        Returns: {
          attempts: number
          challenge_id: string
          creator_id: string
          creator_time_ms: number
          creator_username: string
          expired: boolean
          expires_at: string
          puzzle: Database["public"]["Enums"]["puzzle_t"]
          source_solve_id: string
        }[]
      }
      challenge_results: {
        Args: { p_code: string }
        Returns: {
          dnf: boolean
          is_creator: boolean
          is_guest: boolean
          name: string
          rank: number
          time_ms: number
          user_id: string
        }[]
      }
      challenge_source_visible: { Args: { p_solve: string }; Returns: boolean }
      challenge_start: {
        Args: { p_code: string }
        Returns: {
          participant_id: string
          scramble: string
          started_at: string
        }[]
      }
      daily_done: { Args: { p_event: string }; Returns: boolean }
      daily_leaderboard: {
        Args: {
          p_day?: string
          p_kind: Database["public"]["Enums"]["daily_kind"]
          p_limit?: number
        }
        Returns: {
          ao5_ms: number
          attempts: number
          best_ms: number
          complete: boolean
          dnfs: number
          is_guest: boolean
          name: string
          rank: number
          times: number[]
          user_id: string
        }[]
      }
      daily_my_rank: {
        Args: {
          p_day?: string
          p_kind: Database["public"]["Enums"]["daily_kind"]
        }
        Returns: {
          rank: number
          total: number
        }[]
      }
      daily_start: {
        Args: { p_kind: Database["public"]["Enums"]["daily_kind"] }
        Returns: {
          attempt_idx: number
          participant_id: string
          scramble: string
          started_at: string
        }[]
      }
      daily_streak: {
        Args: {
          p_kind: Database["public"]["Enums"]["daily_kind"]
          p_user: string
        }
        Returns: number
      }
      delete_account: { Args: { p_user: string }; Returns: undefined }
      effective_rd: {
        Args: { rd: number; updated_at: string }
        Returns: number
      }
      ensure_daily_events: { Args: never; Returns: undefined }
      glicko2_f: {
        Args: {
          a: number
          delta: number
          phi: number
          tau: number
          v: number
          x: number
        }
        Returns: number
      }
      glicko2_update: {
        Args: {
          r: number
          rd: number
          rdj: number
          rj: number
          s: number
          sigma: number
        }
        Returns: Record<string, unknown>
      }
      has_password: { Args: never; Returns: boolean }
      has_premium: { Args: { p_user: string }; Returns: boolean }
      housekeeping: { Args: never; Returns: undefined }
      is_room_member: { Args: { p_room: string }; Returns: boolean }
      is_room_member_code: { Args: { p_code: string }; Returns: boolean }
      match_start: {
        Args: { p_match: string }
        Returns: {
          participant_id: string
          scramble: string
          started_at: string
        }[]
      }
      new_room_code: { Args: never; Returns: string }
      player_rank: { Args: { p_user: string }; Returns: number }
      ranked_enqueue: {
        Args: { p_puzzle?: Database["public"]["Enums"]["puzzle_t"] }
        Returns: string
      }
      resolve_match_if_ready: { Args: { p_match: string }; Returns: undefined }
      resolve_round_if_ready: { Args: { p_round: string }; Returns: undefined }
      resolve_vs_ghost: { Args: { p_match: string }; Returns: undefined }
      room_create: {
        Args: { p_format?: Database["public"]["Enums"]["room_format"] }
        Returns: string
      }
      room_heartbeat: { Args: { p_code: string }; Returns: undefined }
      room_join: { Args: { p_code: string }; Returns: string }
      room_ready: {
        Args: { p_code: string; p_ready: boolean }
        Returns: boolean
      }
      room_rematch: {
        Args: { p_code: string; p_user: string }
        Returns: string
      }
      room_round_scramble: { Args: { p_round: string }; Returns: string }
      room_set_format: {
        Args: {
          p_code: string
          p_format: Database["public"]["Enums"]["room_format"]
        }
        Returns: undefined
      }
      room_start_round: {
        Args: { p_code: string }
        Returns: {
          id: string
          resolved_at: string | null
          room_id: string
          round_no: number
          scramble: string
          starts_at: string
          winner: string | null
        }
        SetofOptions: {
          from: "*"
          to: "room_rounds"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      solo_submit: {
        Args: {
          p_flags: string[]
          p_htm: number
          p_inspection_ms: number
          p_moves: Json
          p_qtm: number
          p_scramble: string
          p_time_ms: number
          p_user: string
        }
        Returns: string
      }
      solve_submit: {
        Args: {
          p_dnf: boolean
          p_flags: string[]
          p_htm: number
          p_inspection_ms: number
          p_moves: Json
          p_participant: string
          p_qtm: number
          p_time_ms: number
        }
        Returns: string
      }
      stats_percentiles: { Args: { p_mode?: string }; Returns: Json }
      take_scrambles: {
        Args: { n: number; p_puzzle: Database["public"]["Enums"]["puzzle_t"] }
        Returns: string[]
      }
      username_available: { Args: { p_username: string }; Returns: boolean }
      wca_ao5: { Args: { times: number[] }; Returns: number }
    }
    Enums: {
      daily_kind: "scramble" | "comp"
      match_status: "open" | "both_claimed" | "resolved" | "bye" | "cancelled"
      outcome_t: "win" | "loss" | "draw"
      puzzle_t: "333"
      room_format: "single" | "bo3" | "ao5"
      room_status: "lobby" | "racing" | "finished" | "expired"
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
      daily_kind: ["scramble", "comp"],
      match_status: ["open", "both_claimed", "resolved", "bye", "cancelled"],
      outcome_t: ["win", "loss", "draw"],
      puzzle_t: ["333"],
      room_format: ["single", "bo3", "ao5"],
      room_status: ["lobby", "racing", "finished", "expired"],
    },
  },
} as const

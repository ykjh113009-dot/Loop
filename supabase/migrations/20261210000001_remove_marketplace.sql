-- =============================================================================
-- Remove the Marketplace (NOT YET RUN on the live database; needs approval)
--
-- DESTROYS (marketplace-only data): public.listings (8 rows), listing_images (0),
-- listing_offers (0), listing_saves (0), and the 4 listing functions below.
-- KEEPS: profiles, points + point transactions, leaderboard data, top10_prizes,
-- prize assignments, reward history, admin permissions, and the 1 existing
-- report about a listing (reports.target_type CHECK is left unchanged so that
-- row stays valid).
-- Run inside one transaction; if anything errors nothing changes.
-- =============================================================================
begin;

drop function if exists public.make_listing_offer;
drop function if exists public.respond_listing_offer;
drop function if exists public.withdraw_listing_offer;
drop function if exists public.set_listing_images;

-- CASCADE removes the tables' own policies, triggers, indexes and FKs only.
drop table if exists public.listing_offers cascade;
drop table if exists public.listing_saves  cascade;
drop table if exists public.listing_images cascade;
drop table if exists public.listings       cascade;

commit;

-- FOLLOW-UP (separate migration, after review): redefine the shared functions
-- that still contain an unreachable 'listing' branch (admin_content_list,
-- admin_hide_content, admin_restore_content, admin_edit_content,
-- admin_purge_content, content_can_hide, moderate_report, hold_if_blocked,
-- report_if_held, reports_before_insert, reports_after_insert,
-- achievement_metric, school_stats_phase2) and drop admin_content_feed.

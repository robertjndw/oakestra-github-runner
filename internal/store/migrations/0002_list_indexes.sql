-- ListRunners asks for the live runners of a pool on every reconcile pass and dashboard poll,
-- while removed runners are kept for the retention period.
CREATE INDEX runners_live ON runners(pool_id) WHERE state <> 'removed';

-- The jobs page filters by pool or result and pages backwards by seq.
CREATE INDEX jobs_pool_seq ON jobs(pool_id, seq);
CREATE INDEX jobs_result_seq ON jobs(result, seq);

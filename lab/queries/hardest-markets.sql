-- The markets where the master robot does worst, and where its money went.
WITH ranked AS (
  SELECT seed, total, spread, adverse, inventory, exits,
         RANK() OVER (ORDER BY total) AS place
  FROM games
  WHERE player = 'master'
)
SELECT r.place, r.seed, r.total, r.spread, r.adverse, r.inventory, r.exits, s.total AS still_total
FROM ranked AS r
JOIN games AS s ON s.seed = r.seed AND s.player = 'still'
WHERE r.place <= 5
ORDER BY r.place;

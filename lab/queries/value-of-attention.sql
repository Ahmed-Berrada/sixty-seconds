-- On the same markets, how much more the master robot makes than each other player.
SELECT o.player,
       ROUND(AVG(a.total - o.total), 1) AS average_gap,
       ROUND(100.0 * AVG(a.total > o.total), 1) AS markets_won_pct
FROM games AS a
JOIN games AS o ON o.seed = a.seed AND o.player <> a.player
WHERE a.player = 'master' AND o.player NOT LIKE '% %' -- without the mechanical rules
GROUP BY o.player
ORDER BY average_gap;

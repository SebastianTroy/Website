Vendored, unminified where size allows. Bare `three` imports were rewritten to
relative paths, because an import map would need an inline script. Spark's worker was moved out of
`spark.js` into `spark-worker.js`, because troydev.co.uk blocks workers started from
a string.

- Spark 2.5.0 (`@sparkjsdev/spark`), MIT
- three.js 0.188.0, MIT

# Ensayo de integración de AP4

Registro histórico del ensayo académico. La rama temporal y su lanzador fueron retirados. Para una instalación nueva usa las [instrucciones del backend](../README.md).

El ensayo se hizo en una rama aislada de Neon derivada de la operativa. Se verificaron el destino, los seis clientes históricos, las cinco operaciones y el administrador. Las migraciones se aplicaron en una transacción y se comprobó que conservaran los IDs y las huellas. La API de ensayo usaba un puerto y una cookie propios.

El arranque autenticado y la conservación del historial se mantienen como [pruebas locales del backend](../test/arranque-propietario.test.cjs). El [informe de AP4](../../documentacion/INFORME_AP4.md) documenta los resultados académicos.

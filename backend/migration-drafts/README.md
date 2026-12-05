# Borrador 003 de propietarios

> Registro histórico de AP4. Para instalar la versión actual, consulta el [README del backend](../README.md).


La auditoría de solo lectura confirmó seis clientes, cinco operaciones de tipo `create` y un único usuario activo con acceso local, `admin@adasalon.test`. Las cinco operaciones apuntan a cinco clientes distintos que siguen presentes. No se encontraron referencias inexistentes ni IDs ambiguos. Las dos tablas de datos carecen de una relación con `usuarios`; la referencia desde las operaciones a los clientes es lógica. La auditoría comprobó el formato de las cinco huellas sin obtener ni mostrar sus valores.

## Revisión previa a la ejecución

1. Ratificar que el administrador es el titular de los seis registros históricos. El permiso de acceso local identifica al candidato y el responsable de los datos debe aprobar la asociación.
2. Verificar la ventana de restauración de Neon. Con autorización separada, preparar una rama privada de recuperación o confirmar un punto restaurable inmediatamente anterior al cambio. Restringir quién puede acceder, mantener las huellas en Neon y comprobar allí recuentos, IDs y disponibilidad de la auditoría. El respaldo local selectivo sirve para recuperar clientes, pero la recuperación exacta de idempotencia requiere las huellas originales. [Documentación de ramas de Neon](https://neon.com/docs/introduction/branching)
3. Programar una ventana sin escrituras y repetir los controles de solo lectura. Una diferencia en los recuentos, las referencias o la actividad entre la auditoría y la ventana exige volver a revisar el borrador.
4. Una vez aprobado, promover `003_propietarios.sql` a `backend/migrations/` y ensayarlo primero en una base privada aislada. El migrador ya abre una transacción y registra la versión en ella. Los bloqueos `NOWAIT` hacen que la migración aborte si hay actividad incompatible en las tablas.

El borrador resuelve el UUID del administrador en el momento de la ejecución. Agrega `usuario_id` a ambas tablas, asigna los clientes al administrador y deriva la propiedad de cada operación de un cliente comprobado. Las columnas son anulables, sin valor por defecto, para preservar los insertos de la API actual durante la transición. La asignación solo actualiza las columnas nuevas. Conserva las claves existentes, los campos de negocio y las huellas. Una operación sin cliente vigente obliga a detenerse para confirmar su procedencia. Las operaciones pueden sobrevivir a las bajas de clientes, por lo que conservan su referencia lógica.

## Reversión

Un error antes del commit revierte las columnas, asignaciones, índices y el registro de versión en la misma transacción. Después de un commit, ante incompatibilidades, detener el despliegue y mantener la API anterior. Las columnas anulables son compatibles con ella. Antes de autorizar una reversión de esquema, comprobar si ya existen nuevas asignaciones y conservarlas en un destino restringido. En caso de corrupción, reconciliar primero contra una rama privada anterior al cambio, preservando los registros y las operaciones creados desde entonces. Evitar reemplazar la rama operativa completa para recuperar una parte de los datos.

## Integración posterior

- Resolver el UUID de un usuario activo a partir de la cookie general en Express. Autorizar por propietario cada consulta, alta, edición y baja. Derivar el propietario de la sesión y tratar filas sin propietario como inaccesibles hasta revisarlas.
- Aplicar el mismo ámbito a todo el lote de sincronización y a la búsqueda de un ID de operación repetido. Una operación de otro propietario jamás debe verse ni confirmarse. Antes de admitir IDs iguales entre usuarios, planificar claves compuestas y conservar las huellas y los IDs históricos.
- Aislar el almacenamiento y la cola de Ionic por usuario. Adoptar los datos históricos en el perfil de su titular por un procedimiento explícito. Mantener la sesión provisional hasta verificar el aislamiento y el tratamiento de escrituras sin propietario.

Este directorio queda fuera del descubrimiento automático del migrador. La migración todavía no se ejecutó, ni se creó una rama o una nueva copia remota.

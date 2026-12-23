// GENERADO por tools/instructivos/armar.py: no editar a mano. Pasos escritos y tiempos de cada instructivo «Ver cómo se hace».
// Los videos (public/instructivos/*.mp4) NO viajan con la app: se descargan solo al abrir el instructivo.
export default {
 "adm-alarma": {
  "title": "Alarmas de solicitudes: configurar y atender",
  "video": "instructivos/adm-alarma.mp4",
  "vtt": "instructivos/adm-alarma.vtt",
  "duration": 78.0,
  "roles": [
   "Administración (aprobadores)"
  ],
  "screen": "Aviso rojo de la alarma · Autorizaciones · Panel General",
  "button": "Aviso rojo de la alarma y título «Alarma urgente» del Panel General",
  "chapters": [
   {
    "id": "automatica",
    "title": "Alarma automática de cada solicitud nueva",
    "start": 0.0
   },
   {
    "id": "configurar",
    "title": "Configurar la alarma urgente",
    "start": 25.08
   },
   {
    "id": "atender",
    "title": "Atender la alarma urgente",
    "start": 56.03
   }
  ],
  "steps": [
   {
    "chapter": "automatica",
    "title": "Llega la alarma automática",
    "text": "Cada solicitud nueva hace sonar una alarma roja al aprobador asignado, con el cliente, quién la pidió y hasta qué hora le toca.",
    "start": 0.0
   },
   {
    "chapter": "automatica",
    "title": "Turnos de un minuto",
    "text": "Si nadie la atiende, pasa por turnos de un minuto: el aprobador titular, después Gabriela y Wilfredo, y vuelve a empezar hasta que alguien la atienda.",
    "start": 7.62
   },
   {
    "chapter": "automatica",
    "title": "Atender o abrir",
    "text": "Tocá Atender solicitud para cortar los turnos, o Abrir autorización para ir directo a la solicitud. Atender no es aprobar.",
    "start": 16.63
   },
   {
    "chapter": "configurar",
    "title": "Bajá hasta Alarma urgente",
    "text": "En Panel General, bajá hasta Alarma urgente. Solo lo configura un Administrador General.",
    "start": 25.08
   },
   {
    "chapter": "configurar",
    "title": "Elegí el destinatario inicial",
    "text": "En Destinatario inicial, elegí quién recibe primero la alarma. En el ejemplo, Wilfredo Guzmán.",
    "start": 32.04
   },
   {
    "chapter": "configurar",
    "title": "Elegí el escalamiento",
    "text": "En Escalamiento, marcá los Administradores Generales que reciben la alarma si nadie la atiende en 3 minutos. Con Control podés marcar varios.",
    "start": 39.45
   },
   {
    "chapter": "configurar",
    "title": "Tocá Guardar destinatarios",
    "text": "Tocá Guardar destinatarios y confirmá. Debajo aparece Guardado, con los destinatarios efectivos.",
    "start": 48.63
   },
   {
    "chapter": "atender",
    "title": "Llega la alarma",
    "text": "La alarma urgente aparece en rojo arriba de la pantalla, con sonido, y dice quién la pidió y por qué.",
    "start": 56.03
   },
   {
    "chapter": "atender",
    "title": "Tocá Atender solicitud",
    "text": "Tocá Atender solicitud. Atender no es aprobar: avisa que la estás mirando y corta el escalamiento.",
    "start": 62.69
   },
   {
    "chapter": "atender",
    "title": "Decidí en Aprobaciones",
    "text": "Después decidí como siempre: aprobar, aprobar con cambios, devolver o rechazar. Al decidir, la alarma se cierra.",
    "start": 69.78
   }
  ]
 },
 "adm-asignar": {
  "title": "Asignar el aprobador de cada comercial",
  "video": "instructivos/adm-asignar.mp4",
  "vtt": "instructivos/adm-asignar.vtt",
  "duration": 36.1,
  "roles": [
   "Administración"
  ],
  "screen": "Autorizaciones · Panel General",
  "button": "Títulos «Panel General», «Aprobadores por canal» y «Usuarios Comerciales»",
  "chapters": [
   {
    "id": "aprobadores",
    "title": "Aprobador de cada sucursal o cartera",
    "start": 0.0
   },
   {
    "id": "comerciales",
    "title": "Sucursal o cartera de cada comercial",
    "start": 13.5
   }
  ],
  "steps": [
   {
    "chapter": "aprobadores",
    "title": "Abrí Panel General",
    "text": "En Autorizaciones, abrí Panel General. Solo lo ve Administración.",
    "start": 0.0
   },
   {
    "chapter": "aprobadores",
    "title": "Aprobadores por canal",
    "text": "En Aprobadores por canal, elegí quién aprueba cada sucursal y los vendedores de cartera. Se guarda al elegir.",
    "start": 5.99
   },
   {
    "chapter": "comerciales",
    "title": "Usuarios Comerciales",
    "text": "En Usuarios Comerciales, cada comercial tiene su canal: sucursal o cartera. Elegí el canal y la sucursal, o escribí la cartera.",
    "start": 13.5
   },
   {
    "chapter": "comerciales",
    "title": "Tocá Guardar",
    "text": "Tocá Guardar en la fila. Desde ahí, sus solicitudes le llegan al aprobador de ese canal.",
    "start": 22.85
   },
   {
    "chapter": "comerciales",
    "title": "Comprobalo",
    "text": "El Comercial lo ve en Nueva solicitud, en Responsable de aprobación, apenas elige el cliente.",
    "start": 29.46
   }
  ]
 },
 "adm-configurar": {
  "title": "Panel General: revisión comercial, horarios, cupo y dólar",
  "video": "instructivos/adm-configurar.mp4",
  "vtt": "instructivos/adm-configurar.vtt",
  "duration": 84.7,
  "roles": [
   "Administración"
  ],
  "screen": "Autorizaciones · Panel General",
  "button": "Títulos «Revisión comercial previa a Administración», «Horarios y reemplazos», «Cupo de financiación propia» y «Tipo de cambio · USD»",
  "chapters": [
   {
    "id": "revision",
    "title": "Revisión comercial",
    "start": 0.0
   },
   {
    "id": "horarios",
    "title": "Horarios y reemplazos de aprobadores",
    "start": 31.79
   },
   {
    "id": "cupo",
    "title": "Cupo de financiación propia",
    "start": 57.01
   },
   {
    "id": "usd",
    "title": "Tipo de cambio",
    "start": 74.98
   }
  ],
  "steps": [
   {
    "chapter": "revision",
    "title": "Revisión comercial previa",
    "text": "En Panel General, bajá hasta Revisión comercial previa a Administración. Arranca apagada: las solicitudes van directo a Administración.",
    "start": 0.0
   },
   {
    "chapter": "revision",
    "title": "Encendé y elegí el responsable",
    "text": "Marcá la revisión como encendida y elegí al responsable. Las financiaciones propias le llegan primero a él. El e-cheq sigue directo a Administración.",
    "start": 9.25
   },
   {
    "chapter": "revision",
    "title": "Ausencias",
    "text": "Si el responsable no está, marcalo Ausente, con fechas y motivo: mientras tanto las solicitudes van directo a Administración.",
    "start": 19.2
   },
   {
    "chapter": "revision",
    "title": "Tocá Guardar",
    "text": "Tocá Guardar. El cambio queda registrado.",
    "start": 27.38
   },
   {
    "chapter": "horarios",
    "title": "Cargá el horario",
    "text": "En Horarios y reemplazos, cargá el horario de cada aprobador de lunes a viernes y del sábado. Vacío quiere decir que ese día no trabaja.",
    "start": 31.79
   },
   {
    "chapter": "horarios",
    "title": "Elegí el reemplazo",
    "text": "Elegí quién lo reemplaza fuera de su horario. Si llega una solicitud cuando no está y el reemplazo sí, va al reemplazo; cuando vuelve, lo pendiente vuelve a él.",
    "start": 40.76
   },
   {
    "chapter": "horarios",
    "title": "Guardá el horario",
    "text": "Tocá Guardar horario. Con el casillero Activado arriba, se aplica a las solicitudes nuevas.",
    "start": 50.46
   },
   {
    "chapter": "cupo",
    "title": "Cargá las ventas del mes anterior",
    "text": "En Cupo de financiación propia, escribí las ventas del mes anterior y el porcentaje para financiación propia.",
    "start": 57.01
   },
   {
    "chapter": "cupo",
    "title": "Cupo del mes",
    "text": "Tocá Cargar cupo del mes. Cada financiación propia aprobada lo descuenta. Es informativo: no bloquea. Comercial y los aprobadores lo ven al cargar y al decidir.",
    "start": 64.27
   },
   {
    "chapter": "usd",
    "title": "Cargá la cotización",
    "text": "En Tipo de cambio, escribí cuántos pesos vale un dólar y tocá Guardar cotización. Se usa para mostrar el equivalente en dólares de las solicitudes nuevas.",
    "start": 74.98
   }
  ]
 },
 "adm-cuotas": {
  "title": "Cuotas a cobrar: configurar y revisar cambios",
  "video": "instructivos/adm-cuotas.mp4",
  "vtt": "instructivos/adm-cuotas.vtt",
  "duration": 139.2,
  "roles": [
   "Administración"
  ],
  "screen": "Autorizaciones · Cuotas a cobrar y Comportamiento de pago",
  "button": "Título «Cuotas a cobrar» y «Configuración de cuotas a cobrar»",
  "chapters": [
   {
    "id": "configurar",
    "title": "Activar y configurar la alarma",
    "start": 0.0
   },
   {
    "id": "cambio",
    "title": "Revisar un cambio de importe o vencimiento",
    "start": 44.08
   },
   {
    "id": "entrega",
    "title": "Mercadería pendiente de entrega",
    "start": 71.32
   },
   {
    "id": "directo",
    "title": "Cambio directo de Administración",
    "start": 98.94
   },
   {
    "id": "informe",
    "title": "Comportamiento de pago",
    "start": 113.51
   }
  ],
  "steps": [
   {
    "chapter": "configurar",
    "title": "Abrí Cuotas a cobrar",
    "text": "En Autorizaciones comerciales, abrí Cuotas a cobrar. Administración ve las cuotas de todos los comerciales.",
    "start": 0.0
   },
   {
    "chapter": "configurar",
    "title": "La alarma arranca apagada",
    "text": "Mientras la alarma de cuotas está apagada, las cuotas se registran al aprobarse pero no suena nada ni se envían avisos.",
    "start": 8.04
   },
   {
    "chapter": "configurar",
    "title": "Abrí la Configuración",
    "text": "Abajo, abrí Configuración de cuotas a cobrar y elegí Activada en Alarma de cuotas.",
    "start": 15.64
   },
   {
    "chapter": "configurar",
    "title": "Horarios y plazos",
    "text": "Elegí los dos horarios de aviso, el aviso previo, el día del correo a Administración, los días que suena y cuántas prórrogas se permiten.",
    "start": 21.76
   },
   {
    "chapter": "configurar",
    "title": "Saldo comprobante",
    "text": "Con Cierra sola la cuota saldada, la cuota que el Saldo comprobante ya muestra pagada se cierra sin recibo y no suena.",
    "start": 30.52
   },
   {
    "chapter": "configurar",
    "title": "Tocá Guardar configuración",
    "text": "Tocá Guardar configuración. Desde ese momento suenan los avisos.",
    "start": 38.29
   },
   {
    "chapter": "cambio",
    "title": "Cambios de cuota pendientes",
    "text": "Arriba aparecen los cambios que pidieron los comerciales: el importe vigente, el nuevo y la factura.",
    "start": 44.08
   },
   {
    "chapter": "cambio",
    "title": "Tocá Revisar solicitud",
    "text": "Tocá Revisar solicitud en el cambio.",
    "start": 50.91
   },
   {
    "chapter": "cambio",
    "title": "Revisá y aprobá",
    "text": "Revisá la factura, el importe vigente y el nuevo. Para aprobar, tocá Aprobar cambio. Para rechazar, escribí el motivo y tocá Rechazar.",
    "start": 54.6
   },
   {
    "chapter": "cambio",
    "title": "Cuota actualizada",
    "text": "El cambio se aplica a la cuota y queda en Resoluciones de cuotas, con tu nombre. El comercial ve el nuevo importe.",
    "start": 63.9
   },
   {
    "chapter": "entrega",
    "title": "Revisá la espera de entrega",
    "text": "Si el comercial marcó Mercadería pendiente de entrega, tocá Revisar solicitud.",
    "start": 71.32
   },
   {
    "chapter": "entrega",
    "title": "Aprobá la espera",
    "text": "Al aprobar, se pausan los avisos de esa cuota y se consulta la facturación cada 48 horas. El importe y el vencimiento no cambian.",
    "start": 77.2
   },
   {
    "chapter": "entrega",
    "title": "Avisos pausados",
    "text": "La cuota pasa a Mercadería pendiente de entrega, con la próxima consulta. Cuando los informes muestran la factura, termina la espera y vuelven los avisos. Si hace falta antes, tocá Reanudar avisos.",
    "start": 86.45
   },
   {
    "chapter": "directo",
    "title": "Modificá una cuota",
    "text": "Administración también puede cambiar una cuota directamente: tocá Modificar importe o vencimiento.",
    "start": 98.94
   },
   {
    "chapter": "directo",
    "title": "Aprobar y aplicar",
    "text": "Completá la factura y el nuevo importe o vencimiento, y tocá Aprobar y aplicar. Se aplica al instante y queda registrado.",
    "start": 105.52
   },
   {
    "chapter": "informe",
    "title": "Abrí Comportamiento de pago",
    "text": "En Comportamiento de pago ves cuándo paga cada cliente: a término, con atraso o con prórroga. Se arma solo con las cuotas.",
    "start": 113.51
   },
   {
    "chapter": "informe",
    "title": "Indicadores del período",
    "text": "Elegí el período. Arriba están las cuotas vencidas, el porcentaje pagado a término, el atraso promedio y las prórrogas cumplidas.",
    "start": 121.81
   },
   {
    "chapter": "informe",
    "title": "Por cliente",
    "text": "En la tabla, tocá un cliente para ver sus atrasos cuota por cuota y sus últimos movimientos. Con Descargar para Excel te llevás la tabla.",
    "start": 130.58
   }
  ]
 },
 "adm-decidir": {
  "title": "Revisar y decidir una solicitud",
  "video": "instructivos/adm-decidir.mp4",
  "vtt": "instructivos/adm-decidir.vtt",
  "duration": 99.7,
  "roles": [
   "Administración (aprobadores)"
  ],
  "screen": "Autorizaciones · Aprobaciones",
  "button": "Título «Aprobaciones recibidas», «Bandeja de solicitudes» y la ventana de cada decisión",
  "chapters": [
   {
    "id": "revisar",
    "title": "Revisar la solicitud",
    "start": 0.0
   },
   {
    "id": "aprobar",
    "title": "Aprobar",
    "start": 19.61
   },
   {
    "id": "con-cambios",
    "title": "Aprobar con cambios",
    "start": 36.59
   },
   {
    "id": "rechazar",
    "title": "Rechazar con observación",
    "start": 63.94
   },
   {
    "id": "devolver",
    "title": "Devolver para modificar",
    "start": 83.79
   }
  ],
  "steps": [
   {
    "chapter": "revisar",
    "title": "Abrí Aprobaciones",
    "text": "En Autorizaciones, la pestaña Aprobaciones muestra las solicitudes asignadas a vos. Las pendientes están arriba.",
    "start": 0.0
   },
   {
    "chapter": "revisar",
    "title": "Elegí una solicitud",
    "text": "En la bandeja, tocá la solicitud. Se abre a la derecha.",
    "start": 7.97
   },
   {
    "chapter": "revisar",
    "title": "Revisá el detalle",
    "text": "Revisá el cliente, el importe, las condiciones pedidas y el KPI al momento de la solicitud.",
    "start": 13.01
   },
   {
    "chapter": "aprobar",
    "title": "Tocá Aprobar",
    "text": "Si está todo bien, tocá Aprobar.",
    "start": 19.61
   },
   {
    "chapter": "aprobar",
    "title": "Confirmá la decisión",
    "text": "Se abre la confirmación con el resumen. Tocá Confirmar decisión.",
    "start": 23.23
   },
   {
    "chapter": "aprobar",
    "title": "Quedó aprobada",
    "text": "La solicitud cambia a Aprobada y queda en la trazabilidad, con tu nombre y la hora. El Comercial lo ve al instante.",
    "start": 28.89
   },
   {
    "chapter": "con-cambios",
    "title": "Tocá Aprobar con cambios",
    "text": "Si aprobás otras condiciones, abrí la solicitud y tocá Aprobar con cambios.",
    "start": 36.59
   },
   {
    "chapter": "con-cambios",
    "title": "Cambiá las condiciones",
    "text": "Corregí el importe, las cuotas o los vencimientos. En el ejemplo, el importe baja a 200.000 pesos. La fecha límite de 30 días se mantiene.",
    "start": 42.39
   },
   {
    "chapter": "con-cambios",
    "title": "Escribí la observación",
    "text": "Escribí el motivo. Es obligatorio y el Comercial lo ve en su solicitud.",
    "start": 52.39
   },
   {
    "chapter": "con-cambios",
    "title": "Quedó aprobada con cambios",
    "text": "La solicitud queda Aprobada con cambios, con el calendario nuevo y tu observación.",
    "start": 58.22
   },
   {
    "chapter": "rechazar",
    "title": "Tocá Rechazar",
    "text": "Para rechazar, abrí la solicitud y tocá Rechazar.",
    "start": 63.94
   },
   {
    "chapter": "rechazar",
    "title": "Escribí el motivo",
    "text": "Escribí el motivo del rechazo y qué tiene que hacer el Comercial. Es obligatorio.",
    "start": 68.65
   },
   {
    "chapter": "rechazar",
    "title": "Confirmá",
    "text": "Tocá Confirmar decisión.",
    "start": 74.92
   },
   {
    "chapter": "rechazar",
    "title": "Quedó rechazada",
    "text": "La solicitud queda Rechazada, con el motivo a la vista del Comercial.",
    "start": 78.36
   },
   {
    "chapter": "devolver",
    "title": "Tocá Devolver",
    "text": "Si al Comercial le falta corregir algo, tocá Devolver. La solicitud no se rechaza: vuelve a él para que la modifique.",
    "start": 83.79
   },
   {
    "chapter": "devolver",
    "title": "Explicá qué corregir",
    "text": "Escribí qué tiene que corregir y tocá Confirmar decisión. El Comercial la corrige y la vuelve a enviar con el mismo número.",
    "start": 91.96
   }
  ]
 },
 "com-buscar-cliente": {
  "title": "Buscar el cliente por DNI o CUIT",
  "video": "instructivos/com-buscar-cliente.mp4",
  "vtt": "instructivos/com-buscar-cliente.vtt",
  "duration": 45.7,
  "roles": [
   "Comercial",
   "Administración"
  ],
  "screen": "Autorizaciones · Nueva solicitud",
  "button": "Título «Cargar solicitud»",
  "chapters": [
   {
    "id": "dni",
    "title": "Buscar por DNI",
    "start": 0.0
   },
   {
    "id": "cuit",
    "title": "Buscar por CUIT",
    "start": 34.03
   }
  ],
  "steps": [
   {
    "chapter": "dni",
    "title": "Abrí Nueva solicitud",
    "text": "En Autorizaciones comerciales, tocá Nueva solicitud. El cliente se busca en Cargar solicitud.",
    "start": 0.0
   },
   {
    "chapter": "dni",
    "title": "Escribí el DNI",
    "text": "En Cliente, escribí el DNI sin puntos. También podés escribir el nombre o la razón social.",
    "start": 7.07
   },
   {
    "chapter": "dni",
    "title": "Elegí el cliente de la lista",
    "text": "Aparece la lista de coincidencias, con el documento y la localidad. Tocá el cliente correcto.",
    "start": 13.98
   },
   {
    "chapter": "dni",
    "title": "Comprobá el documento",
    "text": "El documento se completa solo y no se puede cambiar. Si no es el cliente, volvé a buscar.",
    "start": 20.74
   },
   {
    "chapter": "dni",
    "title": "Mirá quién aprueba",
    "text": "El responsable de aprobación también aparece solo: es el asignado a tu sucursal o cartera.",
    "start": 27.45
   },
   {
    "chapter": "cuit",
    "title": "Escribí el CUIT",
    "text": "Para una empresa, escribí el CUIT sin guiones, los once números.",
    "start": 34.03
   },
   {
    "chapter": "cuit",
    "title": "Cliente elegido",
    "text": "Queda elegido el cliente con su CUIT. Ya podés completar el resto de la solicitud.",
    "start": 39.58
   }
  ]
 },
 "com-cuotas": {
  "title": "Cobrar las cuotas de financiación propia",
  "video": "instructivos/com-cuotas.mp4",
  "vtt": "instructivos/com-cuotas.vtt",
  "duration": 145.6,
  "roles": [
   "Comercial"
  ],
  "screen": "Autorizaciones · Cuotas a cobrar",
  "button": "Título «Cuotas a cobrar»",
  "chapters": [
   {
    "id": "alarma",
    "title": "La alarma de cobro",
    "start": 0.0
   },
   {
    "id": "ver",
    "title": "Ver lo que hay que cobrar",
    "start": 16.82
   },
   {
    "id": "recibo",
    "title": "Subir el recibo",
    "start": 39.23
   },
   {
    "id": "prorroga",
    "title": "Pedir prórroga",
    "start": 76.51
   },
   {
    "id": "cambio",
    "title": "Modificar importe o vencimiento",
    "start": 96.62
   },
   {
    "id": "entrega",
    "title": "Mercadería pendiente de entrega",
    "start": 125.42
   }
  ],
  "steps": [
   {
    "chapter": "alarma",
    "title": "Suena Cobro de cuota",
    "text": "A las 9:30 y a las 15:30, de lunes a sábado, suena la alarma Cobro de cuota con tus cuotas vencidas o que vencen hoy.",
    "start": 0.0
   },
   {
    "chapter": "alarma",
    "title": "Tocá Ver cuotas",
    "text": "Tocá Ver cuotas para ir a la lista. Atender solo silencia este aviso: vuelve a sonar hasta que subas el recibo o pidas una prórroga.",
    "start": 8.09
   },
   {
    "chapter": "ver",
    "title": "Cuotas a cobrar",
    "text": "También la abrís desde la pestaña Cuotas a cobrar. Ves tus cuotas de financiación propia aprobadas.",
    "start": 16.82
   },
   {
    "chapter": "ver",
    "title": "Mirá el calendario",
    "text": "El calendario marca cada vencimiento con su importe: vencidas, de hoy y próximas. Tocá un día para ver solo ese día.",
    "start": 23.69
   },
   {
    "chapter": "ver",
    "title": "Lista para cobrar",
    "text": "Debajo están las cuotas vencidas y las de hoy, con los días de atraso, el próximo aviso y el pedido.",
    "start": 32.5
   },
   {
    "chapter": "recibo",
    "title": "Tocá Subir recibo",
    "text": "Cuando el cliente paga, tocá Subir recibo en la cuota.",
    "start": 39.23
   },
   {
    "chapter": "recibo",
    "title": "Adjuntá el comprobante",
    "text": "Tocá el recuadro y elegí la foto o el PDF del recibo o de la transferencia. En la computadora también podés arrastrarlo o pegarlo con Control V.",
    "start": 43.77
   },
   {
    "chapter": "recibo",
    "title": "Fecha, medio e importe",
    "text": "Revisá la fecha de cobro, elegí el medio y confirmá el importe cobrado. Si cobraste menos, escribí lo que cobraste: queda como pago parcial.",
    "start": 53.21
   },
   {
    "chapter": "recibo",
    "title": "Tocá Guardar cobro",
    "text": "Tocá Guardar cobro. La cuota queda cobrada y su alarma se apaga.",
    "start": 62.64
   },
   {
    "chapter": "recibo",
    "title": "Quedó cobrada",
    "text": "En Cobradas aparece con su recibo. Se confirma sola cuando la próxima carga del Saldo comprobante ya no la muestra pendiente.",
    "start": 68.02
   },
   {
    "chapter": "prorroga",
    "title": "Tocá Prórroga",
    "text": "Si el cliente promete pagar otro día, tocá Prórroga en la cuota vencida.",
    "start": 76.51
   },
   {
    "chapter": "prorroga",
    "title": "Elegí cuándo paga y el motivo",
    "text": "Elegí cuándo paga, por ejemplo Mañana, y escribí el motivo. Hasta dos prórrogas por cuota, de hasta siete días.",
    "start": 82.08
   },
   {
    "chapter": "prorroga",
    "title": "Mientras tanto no suena",
    "text": "Hasta esa fecha la alarma no suena. Si ese día no subís el recibo, vuelve a sonar.",
    "start": 90.16
   },
   {
    "chapter": "cambio",
    "title": "Tocá Modificar importe o vencimiento",
    "text": "Si la factura salió por otro importe, o hay que mover el vencimiento, tocá Modificar importe o vencimiento.",
    "start": 96.62
   },
   {
    "chapter": "cambio",
    "title": "Factura y nuevo importe",
    "text": "Escribí el número de factura y el nuevo importe, o la nueva fecha de vencimiento. Abajo ves cómo queda el saldo.",
    "start": 103.67
   },
   {
    "chapter": "cambio",
    "title": "Enviá a Administración",
    "text": "Tocá Enviar a Administración. El cambio se aplica recién cuando Administración lo aprueba.",
    "start": 111.23
   },
   {
    "chapter": "cambio",
    "title": "Queda pendiente",
    "text": "La cuota muestra Cambio pendiente de Administración hasta que lo resuelvan. Mientras tanto sigue el importe vigente.",
    "start": 117.92
   },
   {
    "chapter": "entrega",
    "title": "Marcá Mercadería pendiente de entrega",
    "text": "Si el cliente todavía no recibió la mercadería, marcá Mercadería pendiente de entrega y enviá a Administración. Al aprobarse, se pausan los avisos y se revisa la facturación cada 48 horas.",
    "start": 125.42
   },
   {
    "chapter": "entrega",
    "title": "Queda para Administración",
    "text": "Arriba aparece en Cambios de cuota pendientes. Hasta que Administración la apruebe, la cuota sigue con sus avisos.",
    "start": 137.78
   }
  ]
 },
 "com-echeq": {
  "title": "Solicitar aceptación de e-cheq",
  "video": "instructivos/com-echeq.mp4",
  "vtt": "instructivos/com-echeq.vtt",
  "duration": 42.3,
  "roles": [
   "Comercial",
   "Administración"
  ],
  "screen": "Autorizaciones · Nueva solicitud",
  "button": "Título «Nueva solicitud de autorización» con Aceptación de e-cheq elegida",
  "chapters": [
   {
    "id": "tipo",
    "title": "Elegir el tipo y el cliente",
    "start": 0.0
   },
   {
    "id": "datos",
    "title": "Datos del e-cheq",
    "start": 7.61
   },
   {
    "id": "enviar",
    "title": "Enviar y confirmar",
    "start": 30.77
   }
  ],
  "steps": [
   {
    "chapter": "tipo",
    "title": "Elegí Aceptación de e-cheq",
    "text": "Tocá Aceptación de e-cheq.",
    "start": 0.0
   },
   {
    "chapter": "tipo",
    "title": "Elegí el cliente",
    "text": "Buscá el cliente por CUIT y elegilo de la lista.",
    "start": 3.26
   },
   {
    "chapter": "datos",
    "title": "Pedido e importe",
    "text": "Escribí el pedido y el importe del e-cheq. En el ejemplo, 600.000 pesos.",
    "start": 7.61
   },
   {
    "chapter": "datos",
    "title": "Vencimiento hasta 90 días",
    "text": "Elegí el vencimiento del e-cheq. Puede ser hasta 90 días corridos, el día 90 incluido. En el ejemplo, el 23/03/2027, justo el día 90.",
    "start": 13.68
   },
   {
    "chapter": "datos",
    "title": "Emisor del e-cheq",
    "text": "Si el e-cheq lo emite otra persona o empresa, escribí su nombre y su CUIT. Si lo emite el mismo cliente, dejalo vacío.",
    "start": 22.59
   },
   {
    "chapter": "enviar",
    "title": "Tocá Enviar solicitud",
    "text": "Tocá Enviar solicitud. El e-cheq va directo a Administración y se carga solo en pesos.",
    "start": 30.77
   },
   {
    "chapter": "enviar",
    "title": "Quedó enviada",
    "text": "La solicitud aparece en Recientes como Pendiente de aprobación.",
    "start": 37.39
   }
  ]
 },
 "com-financiacion": {
  "title": "Solicitar financiación propia",
  "video": "instructivos/com-financiacion.mp4",
  "vtt": "instructivos/com-financiacion.vtt",
  "duration": 69.6,
  "roles": [
   "Comercial",
   "Administración"
  ],
  "screen": "Autorizaciones · Nueva solicitud",
  "button": "Título «Nueva solicitud de autorización» con Financiación propia elegida",
  "chapters": [
   {
    "id": "tipo",
    "title": "Elegir el tipo y el cliente",
    "start": 0.0
   },
   {
    "id": "datos",
    "title": "Importe, cuotas y vencimientos",
    "start": 9.76
   },
   {
    "id": "enviar",
    "title": "Enviar y confirmar",
    "start": 57.39
   }
  ],
  "steps": [
   {
    "chapter": "tipo",
    "title": "Elegí Financiación propia",
    "text": "Tocá Financiación propia. Queda marcada en celeste.",
    "start": 0.0
   },
   {
    "chapter": "tipo",
    "title": "Elegí el cliente",
    "text": "Buscá el cliente por DNI o CUIT y elegilo de la lista.",
    "start": 5.01
   },
   {
    "chapter": "datos",
    "title": "Pedido e importe",
    "text": "Escribí el número de pedido y el importe solicitado, sin puntos. En el ejemplo, 240.000 pesos.",
    "start": 9.76
   },
   {
    "chapter": "datos",
    "title": "Pesos y dólares",
    "text": "Debajo del importe ves su equivalente en dólares, con la cotización que cargó Administración. Se autoriza siempre en pesos.",
    "start": 17.66
   },
   {
    "chapter": "datos",
    "title": "Cupo del mes",
    "text": "El recuadro de cupo muestra cuánto queda del cupo de financiación propia del mes. Es informativo: no bloquea la solicitud.",
    "start": 25.85
   },
   {
    "chapter": "datos",
    "title": "Cuotas y frecuencia",
    "text": "Elegí la cantidad de cuotas. Con dos o más, elegí también la frecuencia: semanal, quincenal o mensual.",
    "start": 34.03
   },
   {
    "chapter": "datos",
    "title": "Respetá los 30 días",
    "text": "Todas las cuotas tienen que vencer dentro de los 30 días corridos, el día 30 incluido. Hoy la fecha límite es 22/01/2027. Si una cuota se pasa, el botón no se habilita.",
    "start": 41.73
   },
   {
    "chapter": "datos",
    "title": "Corregí el primer vencimiento",
    "text": "Con el primer vencimiento el 31/12/2026, la segunda cuota vence el 15/01/2027: entra en el plazo.",
    "start": 51.62
   },
   {
    "chapter": "enviar",
    "title": "Tocá Enviar solicitud",
    "text": "Revisá los datos y tocá Enviar solicitud. El botón dice a quién le llega.",
    "start": 57.39
   },
   {
    "chapter": "enviar",
    "title": "Quedó enviada",
    "text": "Salió bien cuando la solicitud aparece en Recientes como Pendiente de aprobación, con su número.",
    "start": 63.11
   }
  ]
 },
 "com-kpi": {
  "title": "Interpretar el KPI de venta sugerida",
  "video": "instructivos/com-kpi.mp4",
  "vtt": "instructivos/com-kpi.vtt",
  "duration": 36.6,
  "roles": [
   "Comercial",
   "Administración"
  ],
  "screen": "Autorizaciones · Nueva solicitud",
  "button": "Recuadro «KPI orientativo» (aparece al elegir el cliente)",
  "chapters": [
   {
    "id": "leer",
    "title": "Leer el KPI",
    "start": 0.0
   },
   {
    "id": "usar",
    "title": "Cómo usarlo",
    "start": 29.17
   }
  ],
  "steps": [
   {
    "chapter": "leer",
    "title": "Mirá el recuadro KPI",
    "text": "Al elegir el cliente aparece el KPI orientativo: lo que el cliente compró con financiación propia, según las cargas diarias de Depósito.",
    "start": 0.0
   },
   {
    "chapter": "leer",
    "title": "Capital identificado",
    "text": "Arriba ves el capital identificado del período. En el ejemplo, 478.389 pesos.",
    "start": 8.6
   },
   {
    "chapter": "leer",
    "title": "Piso y techo",
    "text": "La venta sugerida va del piso, el 125 por ciento, al techo, el 150 por ciento. En el ejemplo, de 597.986,25 a 717.583,50 pesos.",
    "start": 17.28
   },
   {
    "chapter": "usar",
    "title": "No bloquea",
    "text": "El KPI orienta, no bloquea: podés pedir otro importe. Quien aprueba ve el mismo KPI al decidir.",
    "start": 29.17
   }
  ]
 },
 "com-mis-solicitudes": {
  "title": "Ver mis solicitudes: estado, observaciones y urgencia",
  "video": "instructivos/com-mis-solicitudes.mp4",
  "vtt": "instructivos/com-mis-solicitudes.vtt",
  "duration": 86.5,
  "roles": [
   "Comercial"
  ],
  "screen": "Autorizaciones · Nueva solicitud / Historial",
  "button": "Título «Recientes» y título del Historial; «Solicitar aprobación urgente» en el detalle de la solicitud",
  "chapters": [
   {
    "id": "recientes",
    "title": "Recientes",
    "start": 0.0
   },
   {
    "id": "historial",
    "title": "Historial completo",
    "start": 20.39
   },
   {
    "id": "urgente",
    "title": "Pedir aprobación urgente",
    "start": 35.28
   }
  ],
  "steps": [
   {
    "chapter": "recientes",
    "title": "Mirá Recientes",
    "text": "A la derecha de Nueva solicitud, Recientes muestra tus últimas solicitudes con su estado: pendiente, aprobada, aprobada con cambios o rechazada.",
    "start": 0.0
   },
   {
    "chapter": "recientes",
    "title": "Abrí una solicitud",
    "text": "Tocá una solicitud para ver el detalle.",
    "start": 9.02
   },
   {
    "chapter": "recientes",
    "title": "Leé la observación",
    "text": "Si fue rechazada o aprobada con cambios, la observación de quien decidió aparece en el detalle y en la trazabilidad.",
    "start": 13.0
   },
   {
    "chapter": "historial",
    "title": "Abrí el historial",
    "text": "Tocá Ver historial completo, o la pestaña Historial, para ver todas tus solicitudes y filtrarlas.",
    "start": 20.39
   },
   {
    "chapter": "historial",
    "title": "Buscá por estado",
    "text": "Cada fila muestra el número, el cliente, el importe y el estado. Tocá una para ver el detalle y las observaciones.",
    "start": 27.3
   },
   {
    "chapter": "urgente",
    "title": "Elegí tu solicitud pendiente",
    "text": "En Recientes, o en el Historial, buscá tu solicitud que sigue Pendiente de aprobación.",
    "start": 35.28
   },
   {
    "chapter": "urgente",
    "title": "Tocá Solicitar aprobación urgente",
    "text": "Si el cliente necesita la respuesta ya, tocá Solicitar aprobación urgente. Sirve igual para financiación propia y para e-cheq.",
    "start": 41.42
   },
   {
    "chapter": "urgente",
    "title": "Mirá a quién se avisa",
    "text": "La ventana dice a quién le llega primero: tu aprobador asignado. Si nadie la atiende a tiempo, se escala. Si en cambio dice que faltan destinatarios de escalamiento, avisá a Administración: se configuran en Panel General.",
    "start": 49.79
   },
   {
    "chapter": "urgente",
    "title": "Escribí el motivo",
    "text": "Escribí el motivo, al menos diez letras, y tocá Confirmar y enviar alarma.",
    "start": 63.11
   },
   {
    "chapter": "urgente",
    "title": "Comprobá a quién se avisó",
    "text": "Abajo dice Alarma enviada, pendiente de atención, y a quién se avisó. En el ejemplo, a Wilfredo Guzmán, el aprobador asignado.",
    "start": 68.87
   },
   {
    "chapter": "urgente",
    "title": "Sigue pendiente",
    "text": "La alarma no aprueba nada: la solicitud sigue Pendiente de aprobación hasta que el aprobador la resuelva. Cuando decide, la alarma se cierra sola.",
    "start": 77.54
   }
  ]
 },
 "com-preaprob": {
  "title": "Pre-aprobaciones de e-cheq: consultar y usar",
  "video": "instructivos/com-preaprob.mp4",
  "vtt": "instructivos/com-preaprob.vtt",
  "duration": 87.2,
  "roles": [
   "Comercial",
   "Operario Depósito",
   "Administración"
  ],
  "screen": "Autorizaciones · Pre-aprobaciones",
  "button": "Título «Pre-aprobaciones»",
  "chapters": [
   {
    "id": "cargar",
    "title": "Cargar los valores en cartera (Administración)",
    "start": 0.0
   },
   {
    "id": "consultar",
    "title": "Consultar un cliente",
    "start": 34.27
   },
   {
    "id": "usar",
    "title": "Registrar el uso o pedir autorización",
    "start": 62.22
   }
  ],
  "steps": [
   {
    "chapter": "cargar",
    "title": "Abrí Pre-aprobaciones",
    "text": "En Autorizaciones comerciales, abrí Pre-aprobaciones. Cada cliente tiene una ficha con su promedio de e-cheq y hasta cuánto se acepta sin pedir autorización.",
    "start": 0.0
   },
   {
    "chapter": "cargar",
    "title": "Importá los valores en cartera",
    "text": "Administración toca Importar valores en cartera y elige el Excel de Cianbox. Solo cuentan los e-cheq; los rechazados no suman al promedio.",
    "start": 10.1
   },
   {
    "chapter": "cargar",
    "title": "Revisá y confirmá",
    "text": "Antes de guardar ves cuántos valores se toman de cada cliente. Tocá Confirmar importación.",
    "start": 19.14
   },
   {
    "chapter": "cargar",
    "title": "Margen",
    "text": "Con Configurar margen, Administración define cuánto por encima del promedio se acepta. En el ejemplo, 20 por ciento.",
    "start": 25.93
   },
   {
    "chapter": "consultar",
    "title": "Leé el aviso",
    "text": "Solo se aceptan e-cheq emitidos por los CUIT aprobados del cliente. Si es de un tercero, siempre hay que pedir autorización.",
    "start": 34.27
   },
   {
    "chapter": "consultar",
    "title": "Mirá la ficha",
    "text": "Cada ficha muestra la vigencia, el promedio de los últimos 60 días, la cantidad de e-cheq y el máximo aceptado. Aprobado en verde; Consultar si no tiene pre-aprobación vigente.",
    "start": 42.47
   },
   {
    "chapter": "consultar",
    "title": "Simulá el importe",
    "text": "Desplegá la ficha, elegí el CUIT del emisor y escribí el importe del e-cheq. Al instante dice si se acepta o si requiere autorización.",
    "start": 53.61
   },
   {
    "chapter": "usar",
    "title": "Registrá el uso",
    "text": "Si se acepta, tocá Registrar uso, completá el vencimiento y el pedido, y enviá. Queda registrado sin cambiar la vigencia.",
    "start": 62.22
   },
   {
    "chapter": "usar",
    "title": "Tercero o excedido",
    "text": "Si el emisor es un tercero o el importe supera el máximo, dice Requiere autorización.",
    "start": 70.53
   },
   {
    "chapter": "usar",
    "title": "Solicitá autorización",
    "text": "Tocá Solicitar autorización: se arma la solicitud de e-cheq con los datos precargados. Completá el vencimiento y enviá. Va directo a Administración.",
    "start": 77.03
   }
  ]
 },
 "com-revision": {
  "title": "Revisión comercial: aprobar, devolver o rechazar",
  "video": "instructivos/com-revision.mp4",
  "vtt": "instructivos/com-revision.vtt",
  "duration": 82.3,
  "roles": [
   "Revisión comercial (Maxi)",
   "Encargado comercial"
  ],
  "screen": "Autorizaciones · Revisión comercial",
  "button": "Pestaña «Revisión comercial»",
  "chapters": [
   {
    "id": "llega",
    "title": "Llega una solicitud a revisión",
    "start": 0.0
   },
   {
    "id": "aprobar",
    "title": "Aprobar y enviar a Administración",
    "start": 24.94
   },
   {
    "id": "devolver",
    "title": "Devolver para modificar",
    "start": 48.98
   },
   {
    "id": "rechazar",
    "title": "Rechazar definitivamente",
    "start": 61.24
   },
   {
    "id": "corregir",
    "title": "El Comercial corrige y reenvía",
    "start": 69.33
   }
  ],
  "steps": [
   {
    "chapter": "llega",
    "title": "Suena la alarma de revisión",
    "text": "Cuando la revisión comercial está encendida, cada solicitud de financiación propia llega primero a vos, con una alarma roja que suena solo para el responsable.",
    "start": 0.0
   },
   {
    "chapter": "llega",
    "title": "Abrí Revisión comercial",
    "text": "En Autorizaciones comerciales, abrí la pestaña Revisión comercial. Ahí están las solicitudes pendientes de tu revisión.",
    "start": 9.61
   },
   {
    "chapter": "llega",
    "title": "Elegí la solicitud",
    "text": "Tocá la solicitud para ver el detalle: cliente, importe en pesos y dólares, cuotas, KPI y cupo del mes.",
    "start": 17.74
   },
   {
    "chapter": "aprobar",
    "title": "Tocá Aprobar y enviar a Administración",
    "text": "Si está bien, tocá Aprobar y enviar a Administración. Tu aprobación no autoriza la financiación: la decide Administración.",
    "start": 24.94
   },
   {
    "chapter": "aprobar",
    "title": "Confirmá",
    "text": "Podés agregar un comentario para Administración. Tocá Confirmar.",
    "start": 33.7
   },
   {
    "chapter": "aprobar",
    "title": "Pasa a Administración",
    "text": "La solicitud sale de tu bandeja y pasa al aprobador de Administración, con su alarma. El Comercial la ve como Revisada, pendiente de Administración.",
    "start": 39.4
   },
   {
    "chapter": "devolver",
    "title": "Tocá Devolver para modificar",
    "text": "Si hay que cambiar algo, abrí la solicitud y tocá Devolver para modificar.",
    "start": 48.98
   },
   {
    "chapter": "devolver",
    "title": "Explicá qué cambiar",
    "text": "Escribí qué tiene que corregir el Comercial. Es obligatorio. Tocá Confirmar.",
    "start": 54.52
   },
   {
    "chapter": "rechazar",
    "title": "Tocá Rechazar definitivamente",
    "text": "Si no corresponde, tocá Rechazar definitivamente, escribí el motivo y confirmá. No llega a Administración.",
    "start": 61.24
   },
   {
    "chapter": "corregir",
    "title": "Modificaciones solicitadas",
    "text": "El Comercial ve su solicitud como Modificaciones solicitadas, con tu pedido arriba.",
    "start": 69.33
   },
   {
    "chapter": "corregir",
    "title": "Corrige y reenvía",
    "text": "Corrige ahí mismo el importe o las cuotas y toca Reenviar a revisión. Vuelve a vos con el mismo número.",
    "start": 75.28
   }
  ]
 },
 "dep-armar-hoja": {
  "title": "Armar la hoja de ruta",
  "video": "instructivos/dep-armar-hoja.mp4",
  "vtt": "instructivos/dep-armar-hoja.vtt",
  "duration": 130.8,
  "roles": [
   "Operario Depósito",
   "Superior Despacho",
   "Administración"
  ],
  "screen": "Despacho · Constructor",
  "button": "Título «Despacho» y pasos 2, 3 y 4; detalle de la parada («Revisar cobranza»)",
  "chapters": [
   {
    "id": "transportista",
    "title": "Elegir el transportista",
    "start": 0.0
   },
   {
    "id": "pedidos",
    "title": "Ingresar varios pedidos",
    "start": 13.26
   },
   {
    "id": "cobranza",
    "title": "Mercadería y envío: qué se cobra",
    "start": 38.1
   },
   {
    "id": "revisar-cobranza",
    "title": "Revisar una parada (cobranza)",
    "start": 75.86
   },
   {
    "id": "pdf",
    "title": "Resultado en el PDF",
    "start": 97.85
   }
  ],
  "steps": [
   {
    "chapter": "transportista",
    "title": "Elegí el transportista",
    "text": "En el paso 2, tocá el transportista del reparto. En este ejemplo, Vasca.",
    "start": 0.0
   },
   {
    "chapter": "transportista",
    "title": "Quedó elegido",
    "text": "El transportista elegido queda marcado. Si el reparto lleva más de uno, podés marcar varios.",
    "start": 6.32
   },
   {
    "chapter": "pedidos",
    "title": "Escribí los pedidos",
    "text": "En el paso 3, escribí los números de pedido separados por espacio, coma o uno por línea. No hace falta escribir el pedido de envío: se suma solo.",
    "start": 13.26
   },
   {
    "chapter": "pedidos",
    "title": "Tocá Buscar y agregar",
    "text": "Tocá Buscar y agregar. Cada pedido se transforma en una parada de la hoja.",
    "start": 23.18
   },
   {
    "chapter": "pedidos",
    "title": "Revisá las paradas",
    "text": "Cada fila es una parada: fecha, pedido, factura, cliente, domicilio, monto y modo de pago. El envío aparece junto a su pedido.",
    "start": 29.01
   },
   {
    "chapter": "cobranza",
    "title": "Marcá por separado",
    "text": "En la columna Cobrado, la mercadería y el envío se indican por separado. Sí quiere decir que ya está cobrado; No, que el chofer lo tiene que cobrar.",
    "start": 38.1
   },
   {
    "chapter": "cobranza",
    "title": "Mercadería cobrada, envío pendiente",
    "text": "Ejemplo de $20.000 de mercadería y $4.000 de envío. Mercadería cobrada y envío pendiente: se cobran $4.000, solo el envío.",
    "start": 47.96
   },
   {
    "chapter": "cobranza",
    "title": "Las dos cobradas",
    "text": "Mercadería cobrada y envío cobrado: la entrega sale con $0 a cobrar.",
    "start": 57.64
   },
   {
    "chapter": "cobranza",
    "title": "Envío cobrado, mercadería a cobrar",
    "text": "Mercadería a cobrar y envío cobrado: se cobran $20.000, solo la mercadería.",
    "start": 63.58
   },
   {
    "chapter": "cobranza",
    "title": "Las dos a cobrar",
    "text": "Mercadería a cobrar y envío pendiente: se cobran $24.000.",
    "start": 70.05
   },
   {
    "chapter": "revisar-cobranza",
    "title": "Tocá el estado de la fila",
    "text": "Para revisar una parada, tocá el estado de la fila, en la columna Estado.",
    "start": 75.86
   },
   {
    "chapter": "revisar-cobranza",
    "title": "Revisá el cálculo",
    "text": "Se abre el detalle: qué comprobantes se cobran, el saldo de la cuenta corriente y qué pasa con la entrega.",
    "start": 81.43
   },
   {
    "chapter": "revisar-cobranza",
    "title": "Respetá el piso exigible",
    "text": "Cuando la mercadería sale a cobrar, el importe nunca baja del piso exigible de la cuenta corriente. Si algo no cierra, la fila queda en Revisar.",
    "start": 88.33
   },
   {
    "chapter": "pdf",
    "title": "Revisá el total",
    "text": "Arriba de la hoja ves el total a cobrar: $48.000, la suma de las cuatro entregas.",
    "start": 97.85
   },
   {
    "chapter": "pdf",
    "title": "Tocá Despachar e imprimir",
    "text": "Cuando la hoja está lista, tocá Despachar e imprimir.",
    "start": 104.76
   },
   {
    "chapter": "pdf",
    "title": "Confirmá",
    "text": "Se abre el resumen de la hoja. Revisalo y tocá el botón de arriba para confirmar.",
    "start": 109.17
   },
   {
    "chapter": "pdf",
    "title": "Mirá el PDF",
    "text": "En el PDF de la hoja, cada entrega muestra lo que el chofer tiene que cobrar: $4.000, $0, $20.000 y $24.000. Total, $48.000. Si la mercadería ya está cobrada, dice MERCADERÍA COBRADA.",
    "start": 115.44
   }
  ]
 },
 "dep-cargar-informes": {
  "title": "Cargar los informes de Cianbox",
  "video": "instructivos/dep-cargar-informes.mp4",
  "vtt": "instructivos/dep-cargar-informes.vtt",
  "duration": 48.1,
  "roles": [
   "Operario Depósito",
   "Superior Despacho",
   "Administración"
  ],
  "screen": "Despacho · Constructor",
  "button": "Paso 1 «Archivos»",
  "chapters": [
   {
    "id": "cargar",
    "title": "Cargar los informes",
    "start": 0.0
   },
   {
    "id": "comprobar",
    "title": "Comprobar que la carga terminó bien",
    "start": 22.74
   }
  ],
  "steps": [
   {
    "chapter": "cargar",
    "title": "Abrí Despacho",
    "text": "En el menú, tocá Despacho. Arriba a la izquierda está el paso 1, Archivos.",
    "start": 0.0
   },
   {
    "chapter": "cargar",
    "title": "Tené los tres informes",
    "text": "Necesitás tres informes de Cianbox del día: Informe pedidos, Saldo comprobante y Saldo cuenta corriente.",
    "start": 6.2
   },
   {
    "chapter": "cargar",
    "title": "Soltá los archivos",
    "text": "Arrastrá los tres archivos juntos sobre cualquier recuadro, o tocá un recuadro y elegilos. La app reconoce cada uno por sus columnas.",
    "start": 14.22
   },
   {
    "chapter": "comprobar",
    "title": "Revisá los tres recuadros",
    "text": "La carga terminó bien cuando los tres recuadros quedan en verde, con la fecha, la hora y la cantidad de filas de cada informe.",
    "start": 22.74
   },
   {
    "chapter": "comprobar",
    "title": "Mirá los transportistas",
    "text": "En el paso 2 aparece cuántos pedidos tiene cada transportista. Si ves los números, el informe de pedidos se leyó completo.",
    "start": 30.57
   },
   {
    "chapter": "comprobar",
    "title": "Confirmá el estado",
    "text": "Abajo, las barras de configuración y de financiación propia tienen que decir OK. Si alguna dice otra cosa, volvé a cargar los informes.",
    "start": 38.9
   }
  ]
 },
 "dep-consultar-pdf": {
  "title": "Consultar una hoja y su PDF",
  "video": "instructivos/dep-consultar-pdf.mp4",
  "vtt": "instructivos/dep-consultar-pdf.vtt",
  "duration": 24.0,
  "roles": [
   "Operario Depósito",
   "Superior Despacho",
   "Administración"
  ],
  "screen": "Hojas publicadas",
  "button": "Título «Hojas publicadas»",
  "chapters": [
   {
    "id": "buscar",
    "title": "Buscar la hoja",
    "start": 0.0
   },
   {
    "id": "pdf",
    "title": "Ver y descargar el PDF",
    "start": 13.35
   }
  ],
  "steps": [
   {
    "chapter": "buscar",
    "title": "Abrí Hojas publicadas",
    "text": "En el menú, tocá Hojas publicadas.",
    "start": 0.0
   },
   {
    "chapter": "buscar",
    "title": "Buscá por número",
    "text": "Escribí el número de hoja, o usá los filtros de fecha y transportista, y tocá Buscar.",
    "start": 3.7
   },
   {
    "chapter": "buscar",
    "title": "Tocá Ver",
    "text": "En la fila de la hoja, tocá Ver.",
    "start": 9.81
   },
   {
    "chapter": "pdf",
    "title": "Abrí el detalle completo",
    "text": "Abajo, tocá Acciones y detalle completo.",
    "start": 13.35
   },
   {
    "chapter": "pdf",
    "title": "Descargá el PDF",
    "text": "Tocá el PDF de la hoja. Es el mismo que se imprimió al publicar, con los mismos importes.",
    "start": 17.31
   }
  ]
 },
 "dep-corregir-borrador": {
  "title": "Corregir un borrador",
  "video": "instructivos/dep-corregir-borrador.mp4",
  "vtt": "instructivos/dep-corregir-borrador.vtt",
  "duration": 62.1,
  "roles": [
   "Operario Depósito",
   "Superior Despacho",
   "Administración"
  ],
  "screen": "Borradores de despacho",
  "button": "Título «Borradores»",
  "chapters": [
   {
    "id": "abrir",
    "title": "Abrir el borrador",
    "start": 0.0
   },
   {
    "id": "corregir",
    "title": "Corregir y completar",
    "start": 17.33
   },
   {
    "id": "guardar",
    "title": "Se guarda solo",
    "start": 55.16
   }
  ],
  "steps": [
   {
    "chapter": "abrir",
    "title": "Abrí Borradores de despacho",
    "text": "En el menú, tocá Borradores de despacho. Ves las hojas que todavía no se publicaron, con su transportista y sus pedidos.",
    "start": 0.0
   },
   {
    "chapter": "abrir",
    "title": "Tocá Abrir borrador",
    "text": "Buscá la hoja en la lista y tocá Abrir borrador.",
    "start": 7.96
   },
   {
    "chapter": "abrir",
    "title": "Se abre en Despacho",
    "text": "La hoja se abre en Despacho, con todas sus paradas tal como quedaron.",
    "start": 12.15
   },
   {
    "chapter": "corregir",
    "title": "Corregí el dato",
    "text": "Tocá el campo que está mal y escribí el dato correcto. En el ejemplo, el domicilio del cliente.",
    "start": 17.33
   },
   {
    "chapter": "corregir",
    "title": "Agregá el pedido que faltó",
    "text": "Si faltó un pedido, escribilo en el paso 3 y tocá Buscar y agregar. Se suma como una parada más.",
    "start": 24.01
   },
   {
    "chapter": "corregir",
    "title": "Revisá la parada nueva",
    "text": "La parada nueva aparece en la tabla, con su cliente, su domicilio y su monto.",
    "start": 31.4
   },
   {
    "chapter": "corregir",
    "title": "Mirá el estado",
    "text": "Si una fila dice Revisar, tocá el estado para ver el motivo y corregí lo que haga falta.",
    "start": 37.2
   },
   {
    "chapter": "corregir",
    "title": "Leé el motivo",
    "text": "El detalle muestra el cálculo de la parada. El motivo del aviso está en la lista amarilla, arriba de la hoja: el estado del pedido no indica transportista y se asignó el elegido, que es el correcto.",
    "start": 43.47
   },
   {
    "chapter": "guardar",
    "title": "No hace falta guardar",
    "text": "Cada cambio se guarda solo en el borrador. Podés cerrar y seguir más tarde desde Borradores de despacho.",
    "start": 55.16
   }
  ]
 },
 "dep-publicar": {
  "title": "Publicar la hoja (transporte interno)",
  "video": "instructivos/dep-publicar.mp4",
  "vtt": "instructivos/dep-publicar.vtt",
  "duration": 37.9,
  "roles": [
   "Operario Depósito",
   "Superior Despacho",
   "Administración"
  ],
  "screen": "Despacho · ventana «Publicar hoja»",
  "button": "Encabezado de la ventana «PUBLICAR HOJA»",
  "chapters": [
   {
    "id": "publicar",
    "title": "Publicar la hoja",
    "start": 0.0
   },
   {
    "id": "listo",
    "title": "Cómo saber que salió bien",
    "start": 28.32
   }
  ],
  "steps": [
   {
    "chapter": "publicar",
    "title": "Tocá Publicar hoja",
    "text": "Con todas las filas en Listo, tocá Publicar hoja.",
    "start": 0.0
   },
   {
    "chapter": "publicar",
    "title": "Elegí el responsable",
    "text": "Elegí quién lleva la hoja.",
    "start": 4.58
   },
   {
    "chapter": "publicar",
    "title": "Elegí el vehículo",
    "text": "Elegí el vehículo. Es obligatorio para el transporte interno.",
    "start": 7.94
   },
   {
    "chapter": "publicar",
    "title": "Revisá el resumen",
    "text": "Revisá el recuadro de estado: con Listo, o Listo con advertencias, se puede publicar. Abajo están las paradas; los bultos son opcionales.",
    "start": 13.33
   },
   {
    "chapter": "publicar",
    "title": "Confirmá",
    "text": "Tocá Publicar hoja, arriba o al pie de la ventana. Tocalo una sola vez.",
    "start": 22.49
   },
   {
    "chapter": "listo",
    "title": "La hoja quedó publicada",
    "text": "Salió bien cuando el botón dice Publicada con el número de hoja y abajo aparece Hoja publicada y PDF generado. El transportista ya la ve en su celular.",
    "start": 28.32
   }
  ]
 },
 "dep-revisar-importe": {
  "title": "Cargar el importe a cobrar cuando el informe no lo trae",
  "video": "instructivos/dep-revisar-importe.mp4",
  "vtt": "instructivos/dep-revisar-importe.vtt",
  "duration": 62.9,
  "roles": [
   "Operario Depósito",
   "Superior Despacho",
   "Administración"
  ],
  "screen": "Despacho · Constructor",
  "button": "Detalle de la parada («Revisá el importe a cobrar»)",
  "chapters": [
   {
    "id": "detectar",
    "title": "Detectar la parada sin saldo",
    "start": 0.0
   },
   {
    "id": "cargar",
    "title": "Cargar el importe a cobrar",
    "start": 15.48
   }
  ],
  "steps": [
   {
    "chapter": "detectar",
    "title": "Agregá el pedido como siempre",
    "text": "Escribí el pedido y tocá Buscar y agregar. Si su factura no está en el informe Saldo comprobante, la parada queda con el total a cobrar PENDIENTE.",
    "start": 0.0
   },
   {
    "chapter": "detectar",
    "title": "Casos para revisar",
    "text": "Arriba, Casos para revisar suma esa parada: queda pendiente hasta que cargues el importe.",
    "start": 9.17
   },
   {
    "chapter": "cargar",
    "title": "Tocá el estado de la fila",
    "text": "Tocá el estado de la fila, en la columna Estado, para abrir el detalle.",
    "start": 15.48
   },
   {
    "chapter": "cargar",
    "title": "Revisá el importe a cobrar",
    "text": "El detalle avisa que la factura no está en el Saldo comprobante. Pasa lo mismo con una refacturación pendiente. El importe nunca se toma del informe de Pedidos: lo cargás vos.",
    "start": 20.93
   },
   {
    "chapter": "cargar",
    "title": "Escribí el importe de mercadería",
    "text": "En Importe de mercadería, escribí lo que el chofer tiene que cobrar. Vacío no es cero: si no hay que cobrar nada, escribí 0.",
    "start": 32.31
   },
   {
    "chapter": "cargar",
    "title": "Tocá Guardar importe",
    "text": "Tocá Guardar importe. La parada queda con Importe guardado por Despacho y el total a cobrar se actualiza.",
    "start": 40.93
   },
   {
    "chapter": "cargar",
    "title": "Comprobá el total",
    "text": "Arriba, el total a cobrar ya incluye el importe que guardaste.",
    "start": 48.26
   },
   {
    "chapter": "cargar",
    "title": "Ya se puede publicar",
    "text": "Al publicar, el resumen dice que se puede publicar: la parada sale con el importe que cargaste. Mientras el importe esté vacío, la parada queda pendiente.",
    "start": 53.15
   }
  ]
 },
 "dep-seguimiento": {
  "title": "Seguir una autorización y pedir aprobación urgente",
  "video": "instructivos/dep-seguimiento.mp4",
  "vtt": "instructivos/dep-seguimiento.vtt",
  "duration": 39.8,
  "roles": [
   "Operario Depósito",
   "Superior Despacho",
   "Administración"
  ],
  "screen": "Autorizaciones · Seguimiento",
  "button": "Título de la pestaña «Seguimiento»",
  "chapters": [
   {
    "id": "seguir",
    "title": "Ver el estado",
    "start": 0.0
   },
   {
    "id": "urgente",
    "title": "Pedir aprobación urgente",
    "start": 15.2
   }
  ],
  "steps": [
   {
    "chapter": "seguir",
    "title": "Abrí Seguimiento",
    "text": "En Autorizaciones comerciales, la pestaña Seguimiento muestra el estado de las solicitudes. No se puede aprobar desde acá.",
    "start": 0.0
   },
   {
    "chapter": "seguir",
    "title": "Elegí la solicitud",
    "text": "Tocá la solicitud del pedido que estás preparando. Ves si está pendiente, aprobada o rechazada.",
    "start": 8.25
   },
   {
    "chapter": "urgente",
    "title": "Tocá Solicitar aprobación urgente",
    "text": "Cada solicitud nueva ya avisa sola al aprobador. Si esa alarma ya se atendió, sigue pendiente y el cliente está esperando, tocá Solicitar aprobación urgente.",
    "start": 15.2
   },
   {
    "chapter": "urgente",
    "title": "Escribí el motivo",
    "text": "Escribí el motivo, al menos diez letras, y tocá Confirmar y enviar alarma.",
    "start": 25.17
   },
   {
    "chapter": "urgente",
    "title": "Alarma enviada",
    "text": "Salió bien cuando dice Alarma enviada, pendiente de atención. Si nadie la atiende en 3 minutos, se avisa a los demás administradores.",
    "start": 30.88
   }
  ]
 }
};

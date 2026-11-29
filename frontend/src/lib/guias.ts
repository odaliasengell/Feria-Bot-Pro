import type { Role } from '../types';

/**
 * Contenido de la ayuda de cada rol: el recorrido interactivo (pocos pasos, sobre la pantalla real) y la guía completa
 * de la página «Ayuda» (pasos y preguntas frecuentes). Se escribe en un solo lugar para que ambos digan lo mismo.
 */

export interface PasoRecorrido {
  /** Valor de `data-tour` del elemento que se resalta. Si no está a la vista, el paso se muestra centrado. */
  ancla: string;
  titulo: string;
  texto: string;
}

export interface PasoGuia {
  titulo: string;
  texto: string;
  /** Dónde se hace, tal como aparece en el menú. */
  donde?: string;
}

export interface SeccionGuia {
  titulo: string;
  pasos: PasoGuia[];
}

export interface Pregunta {
  p: string;
  r: string;
}

export interface Guia {
  titulo: string;
  resumen: string;
  recorrido: PasoRecorrido[];
  secciones: SeccionGuia[];
  preguntas: Pregunta[];
}

export const GUIAS: Record<Role, Guia> = {
  organizador: {
    titulo: 'Organizador',
    resumen: 'Creas la feria, cargas las empresas, difundes el registro y el día del evento controlas la entrada.',
    recorrido: [
      {
        ancla: 'feria',
        titulo: 'La feria con la que trabajas',
        texto: 'Todo el panel muestra los datos de esta feria. Si organizas varias, cámbiala aquí.',
      },
      {
        ancla: 'nav-/organizador/ferias',
        titulo: 'Mis ferias',
        texto: 'Crea tus ferias, abre o cierra las inscripciones y saca el enlace y los carteles de registro.',
      },
      {
        ancla: 'nav-/organizador/empresas',
        titulo: 'Empresas',
        texto: 'Carga las empresas una a una o desde Excel. Cada una recibe su acceso por correo para completar su ficha.',
      },
      {
        ancla: 'nav-/organizador/acceso',
        titulo: 'Acceso, el día de la feria',
        texto: 'Escanea la tarjeta QR de cada visitante en la entrada para registrar que asistió.',
      },
      {
        ancla: 'nav-/organizador/leads',
        titulo: 'Leads',
        texto: 'Mira qué visitantes registró cada empresa en su stand y descárgalo en Excel.',
      },
      {
        ancla: 'nav-/organizador/ayuda',
        titulo: '¿Dudas? Aquí está la ayuda',
        texto: 'La guía completa paso a paso y las preguntas frecuentes. Desde ahí puedes repetir este recorrido.',
      },
    ],
    secciones: [
      {
        titulo: 'Antes de la feria',
        pasos: [
          {
            titulo: 'Crea la feria',
            donde: 'Mis ferias → Nueva feria',
            texto: 'Escribe el nombre, las fechas, el lugar y el rubro. El aforo es opcional y no puede pasar el límite de tu plan.',
          },
          {
            titulo: 'Elígela para trabajar en ella',
            donde: 'Mis ferias → Administrar',
            texto: 'El selector de arriba muestra la feria elegida; las demás secciones trabajan sobre ella.',
          },
          {
            titulo: 'Carga las empresas participantes',
            donde: 'Empresas → Nueva empresa o Importar desde Excel',
            texto: 'Con su correo, cada empresa recibe un enlace para crear su propia contraseña (tú no la conoces). Para muchas, usa la plantilla de Excel.',
          },
          {
            titulo: 'Abre las inscripciones y difunde el registro',
            donde: 'Mis ferias → interruptor «Inscripciones» e ícono de enlace',
            texto: 'Comparte el enlace o imprime los carteles con QR. Con un cartel por canal (redes, entrada, prensa) sabrás de dónde llegó cada visitante.',
          },
          {
            titulo: 'Revisa que todo esté listo',
            donde: 'Resumen',
            texto: 'Mientras la feria es próxima, el Resumen te muestra qué falta: fichas incompletas, empresas sin acceso, aforo, inscripciones.',
          },
        ],
      },
      {
        titulo: 'El día de la feria',
        pasos: [
          {
            titulo: 'Registra las entradas',
            donde: 'Acceso',
            texto: 'Escanea la tarjeta QR del visitante con la cámara o escribe su código. Tras cada entrada, el escáner queda listo para el siguiente.',
          },
          {
            titulo: 'Inscribe a quien llega sin registro',
            donde: 'Visitantes → Registrar visitante',
            texto: 'Llena sus datos y entrégale su tarjeta con QR en el momento (puedes imprimirla o mostrarla en pantalla).',
          },
          {
            titulo: 'Sigue la feria en vivo',
            donde: 'Resumen',
            texto: 'El «Modo feria» muestra cuántos entraron hoy, los escaneos de la última hora y el stand más visitado. Se actualiza solo.',
          },
        ],
      },
      {
        titulo: 'Después de la feria',
        pasos: [
          {
            titulo: 'Descarga el reporte final',
            donde: 'Resumen → Descargar reporte',
            texto: 'Asistencia, contactos por empresa, interés de los visitantes y de qué canal llegaron, en Excel.',
          },
          {
            titulo: 'Revisa los leads',
            donde: 'Leads',
            texto: 'Cada visitante con las empresas que lo registraron, su interés y en qué va el seguimiento. El seguimiento lo lleva cada empresa; tú lo ves, filtras y exportas.',
          },
          {
            titulo: 'Repite la feria el próximo año',
            donde: 'Mis ferias → Duplicar',
            texto: 'Copia la descripción, el lugar, el aforo y la portada con las fechas nuevas. Las empresas se cargan de nuevo (con Excel es rápido).',
          },
        ],
      },
    ],
    preguntas: [
      {
        p: 'Un visitante no trae su tarjeta, ¿qué hago?',
        r: 'En Acceso escribe su código (está en el correo que recibió) o búscalo por nombre en Visitantes. Si no está inscrito, regístralo en Visitantes → Registrar visitante.',
      },
      {
        p: '¿Cómo cambio de feria?',
        r: 'Con el selector de arriba («Cambiar») o desde Mis ferias → Administrar.',
      },
      {
        p: 'Una empresa no recibió su acceso',
        r: 'Que revise su carpeta de spam. Si el correo estaba mal, corrígelo en Empresas → Editar y pulsa el ícono de enviar para mandarle un enlace nuevo (vence en 7 días). En la columna Ficha, «Sin activar» indica que aún no creó su contraseña.',
      },
      {
        p: '¿Cuántas ferias, empresas y visitantes puedo tener?',
        r: 'Depende de tu plan. Lo ves en Mi cuenta, con lo que llevas usado en cada feria.',
      },
      {
        p: 'Mi sesión se cerró sola',
        r: 'Por seguridad se cierra tras 30 minutos sin actividad; antes aparece un aviso para seguir conectado.',
      },
    ],
  },

  empresa: {
    titulo: 'Empresa expositora',
    resumen: 'Completas tu ficha, escaneas la tarjeta de los visitantes en tu stand y das seguimiento a cada contacto.',
    recorrido: [
      {
        ancla: 'nav-/empresa/ficha',
        titulo: 'Tu ficha digital',
        texto: 'Es lo que ve el visitante al escanear el QR de tu stand: logo, descripción, servicios, fotos y contacto. Desde aquí imprimes ese QR.',
      },
      {
        ancla: 'nav-/empresa/escanear',
        titulo: 'Escanea a los visitantes',
        texto: 'En tu stand, escanea la tarjeta QR del visitante y elige qué seguimiento necesita. Así se guarda como lead.',
      },
      {
        ancla: 'leads',
        titulo: 'Tus leads',
        texto: 'Aquí aparecen los contactos que registraste. Cambia su estado a medida que los atiendes y descárgalos en Excel.',
      },
      {
        ancla: 'nav-/empresa/equipo',
        titulo: 'Tu equipo',
        texto: 'Si varias personas atienden el stand, crea una cuenta para cada una: verás quién registró cada contacto.',
      },
      {
        ancla: 'nav-/empresa/ayuda',
        titulo: '¿Dudas? Aquí está la ayuda',
        texto: 'La guía completa paso a paso y las preguntas frecuentes. Desde ahí puedes repetir este recorrido.',
      },
    ],
    secciones: [
      {
        titulo: 'Antes de la feria',
        pasos: [
          {
            titulo: 'Completa tu ficha',
            donde: 'Mi ficha',
            texto: 'Sube tu logo, escribe qué hace tu empresa, agrega tus servicios y 2 o 3 fotos. Revisa tu contacto y guarda.',
          },
          {
            titulo: 'Imprime el QR de tu stand',
            donde: 'Mi ficha → Imprimir cartel',
            texto: 'Colócalo a la vista. Cualquier visitante que lo escanee con su celular abre tu ficha.',
          },
          {
            titulo: 'Agrega a tu equipo (opcional)',
            donde: 'Mi equipo → Agregar vendedor',
            texto: 'Cada vendedor entra con su propio correo y contraseña y escanea desde su celular.',
          },
        ],
      },
      {
        titulo: 'En la feria',
        pasos: [
          {
            titulo: 'Escanea la tarjeta del visitante',
            donde: 'Escanear',
            texto: 'Apunta la cámara al QR de su tarjeta. Si no tienes cámara, escribe el código que aparece debajo del QR.',
          },
          {
            titulo: 'Califica el contacto',
            texto: 'Elige el seguimiento: interesado, agendar visita, enviar correo o no interesado. Agrega una nota si quieres recordar algo.',
          },
          {
            titulo: 'Guarda y sigue con el siguiente',
            texto: 'El contacto queda en «Mis leads» con sus datos. Si lo vuelves a escanear, puedes actualizar la calificación.',
          },
        ],
      },
      {
        titulo: 'Después de la feria',
        pasos: [
          {
            titulo: 'Da seguimiento',
            donde: 'Mis leads',
            texto: 'Abre cada contacto y cambia su estado (nuevo, contactado, cotizado, cerrado). La calificación y la nota las puedes editar en cualquier momento, también después de la feria.',
          },
          {
            titulo: 'Descarga tus contactos',
            donde: 'Mis leads → Excel',
            texto: 'Para pasarlos a tu CRM o a tu equipo de ventas.',
          },
        ],
      },
    ],
    preguntas: [
      {
        p: 'No tengo cámara o no funciona',
        r: 'Escribe el código de la tarjeta (FB-…) en el campo debajo del escáner. La cámara solo funciona en páginas seguras (https).',
      },
      {
        p: 'Dice que el visitante no está inscrito',
        r: 'Solo se aceptan visitantes de tu feria. Pídele que se inscriba desde la página de la feria o en la entrada.',
      },
      {
        p: 'Olvidé mi contraseña',
        r: 'En Ingresar → Empresa, usa «¿Olvidaste tu contraseña?». Te llega un código al correo para crear una nueva.',
      },
      {
        p: '¿Qué datos del visitante recibo?',
        r: 'Su nombre, correo, teléfono, ciudad y empresa (si la indicó). Úsalos solo para el seguimiento comercial de la feria.',
      },
    ],
  },

  visitante: {
    titulo: 'Visitante',
    resumen: 'Te inscribes gratis, recibes tu tarjeta con QR y las empresas que visitas guardan tu contacto con un escaneo.',
    recorrido: [
      {
        ancla: 'tarjeta',
        titulo: 'Tu tarjeta con QR',
        texto: 'Muéstrala en la entrada y en los stands. Guárdala en tu celular o imprímela: también funciona sin conexión.',
      },
      {
        ancla: 'nav-/visitante/escanear',
        titulo: 'Escanea los stands',
        texto: 'Escanea el QR de un stand para ver la ficha de la empresa: sus servicios, fotos y cómo contactarla.',
      },
      {
        ancla: 'registraron',
        titulo: 'Empresas que te registraron',
        texto: 'Cuando una empresa escanea tu tarjeta, aparece aquí con sus datos para que tú también puedas contactarla.',
      },
      {
        ancla: 'nav-/visitante/ferias',
        titulo: 'Tus ferias',
        texto: 'Inscríbete a otras ferias con la misma tarjeta y revisa el historial de las anteriores.',
      },
      {
        ancla: 'nav-/visitante/ayuda',
        titulo: '¿Dudas? Aquí está la ayuda',
        texto: 'La guía completa y las preguntas frecuentes. Desde ahí puedes repetir este recorrido.',
      },
    ],
    secciones: [
      {
        titulo: 'Antes de la feria',
        pasos: [
          {
            titulo: 'Inscríbete',
            donde: 'Ferias → Inscribirme',
            texto: 'Completa tus datos y confirma tu correo con el código que te enviamos. Es gratis.',
          },
          {
            titulo: 'Guarda tu tarjeta',
            donde: 'Mi tarjeta',
            texto: 'Descárgala o imprímela. También te llega por correo y se abre sin internet una vez cargada.',
          },
        ],
      },
      {
        titulo: 'En la feria',
        pasos: [
          {
            titulo: 'Muestra tu QR en la entrada',
            texto: 'El personal lo escanea para registrar tu ingreso.',
          },
          {
            titulo: 'Deja que los stands te escaneen',
            texto: 'Cada empresa que escanee tu tarjeta guarda tu contacto, y tú la ves en «Empresas que registraron tu visita».',
          },
          {
            titulo: 'Escanea el QR de los stands',
            donde: 'Escanear stand',
            texto: 'Abre la ficha de la empresa con sus servicios y contacto, y queda guardada en tu historial.',
          },
        ],
      },
      {
        titulo: 'Después de la feria',
        pasos: [
          {
            titulo: 'Revisa tu historial',
            donde: 'Ferias → Ferias anteriores',
            texto: 'Las empresas que visitaste en cada feria, con su contacto.',
          },
        ],
      },
    ],
    preguntas: [
      {
        p: 'Perdí mi tarjeta o cambié de celular',
        r: 'En Ingresar → Visitante escribe tu correo: te enviamos un código para entrar y ver tu tarjeta de nuevo.',
      },
      {
        p: '¿Qué datos ven las empresas?',
        r: 'Solo las que escanean tu tarjeta: tu nombre, correo, teléfono, ciudad y empresa. Puedes editarlos en Mi cuenta.',
      },
      {
        p: '¿Puedo usar la misma tarjeta en otra feria?',
        r: 'Sí. Inscríbete a la otra feria desde «Ferias» y usa el mismo código.',
      },
      {
        p: '¿Cómo borro mi cuenta?',
        r: 'En Mi cuenta → Zona de peligro. Se borran tu tarjeta, tus inscripciones y tu historial.',
      },
    ],
  },

  superadmin: {
    titulo: 'Super Administrador',
    resumen: 'Administras los clientes de FeriaBot Pro: solicitudes de planes, organizadores, precios y soporte.',
    recorrido: [
      {
        ancla: 'nav-/admin/solicitudes',
        titulo: 'Solicitudes',
        texto: 'Quien contrata un plan con transferencia aparece aquí. Revisa el comprobante y aprueba para crear su cuenta.',
      },
      {
        ancla: 'nav-/admin/organizadores',
        titulo: 'Organizadores',
        texto: 'Tus clientes: su plan, la vigencia y cuánto usan. Desde aquí renuevas, cambias de plan o suspendes una cuenta.',
      },
      {
        ancla: 'nav-/admin/planes',
        titulo: 'Planes y precios',
        texto: 'Los precios y límites de cada plan, y los datos de la cuenta para transferencias. Se muestran en la página principal.',
      },
      {
        ancla: 'nav-/admin/registros',
        titulo: 'Registros',
        texto: 'Constancia de los accesos y de lo que hace el equipo, y de cada aceptación de la política de datos (LOPDP).',
      },
      {
        ancla: 'nav-/admin/ayuda',
        titulo: '¿Dudas? Aquí está la ayuda',
        texto: 'La guía de cada rol, también la de tus clientes, para darles soporte.',
      },
    ],
    secciones: [
      {
        titulo: 'Clientes',
        pasos: [
          {
            titulo: 'Aprueba las solicitudes',
            donde: 'Solicitudes',
            texto: 'Las transferencias esperan tu revisión; al aprobar se crea la cuenta del organizador y le llega su acceso. Los pagos con tarjeta se aprueban solos.',
          },
          {
            titulo: 'Crea o edita un organizador',
            donde: 'Organizadores → Nuevo organizador',
            texto: 'Define su plan y la vigencia. Al suspenderlo se cierran sus sesiones y no puede ingresar; sus datos se conservan.',
          },
          {
            titulo: 'Atiende los vencimientos',
            donde: 'Resumen',
            texto: 'Las cuentas por vencer y vencidas aparecen destacadas para que las renueves a tiempo.',
          },
        ],
      },
      {
        titulo: 'Plataforma',
        pasos: [
          {
            titulo: 'Ajusta planes y precios',
            donde: 'Planes',
            texto: 'Precio mensual y anual, ferias a la vez, empresas y visitantes por feria. Completa también los datos de transferencia.',
          },
          {
            titulo: 'Responde los mensajes',
            donde: 'Mensajes',
            texto: 'Lo que escriben en Contacto. A la derecha editas los datos de contacto que se publican en la web.',
          },
          {
            titulo: 'Da soporte con cuidado',
            donde: 'Ferias y Visitantes',
            texto: 'Puedes corregir datos de cualquier cliente; cada ficha de visitante que abres queda registrada.',
          },
        ],
      },
    ],
    preguntas: [
      {
        p: 'Un organizador dice que no puede crear ferias',
        r: 'Revisa en Organizadores si su plan venció o llegó al límite de ferias a la vez.',
      },
      {
        p: '¿Quién más puede entrar a este panel?',
        r: 'Las personas de Equipo. Al agregarlas eliges su rol: Administración (todo) o Soporte (ve todo, no cambia nada). Les llega un enlace para crear su contraseña y entran por /ingresar?rol=superadmin.',
      },
    ],
  },
};

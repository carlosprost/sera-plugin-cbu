/**
 * Validador de CBU Bancario 🏦
 * Plugin Oficial de SERA v4
 *
 * Valida la integridad estructural de CBUs de 22 dígitos en Argentina (Modulo 10 compuesto).
 * Detecta el banco de origen en base a los primeros dígitos y formatea la celda.
 */

(function () {
  'use strict';

  if (typeof window.SeraAPI === 'undefined') {
    console.error('[Validador CBU] window.SeraAPI no está disponible.');
    return;
  }

  const api = window.SeraAPI;
  const PLUGIN_ID = 'sera-plugin-cbu';

  // Catálogo de bancos por código de 3 dígitos
  const CATALOGO_BANCOS = {
    '007': 'Galicia',
    '011': 'Nación',
    '014': 'Provincia',
    '015': 'ICBC',
    '016': 'Citibank',
    '017': 'BBVA',
    '020': 'Banco Córdoba',
    '027': 'Supervielle',
    '029': 'Banco Ciudad',
    '034': 'Patagonia',
    '044': 'Hipotecario',
    '072': 'Santander',
    '083': 'Chubut',
    '086': 'Santa Cruz',
    '093': 'Credicoop',
    '097': 'Banco Neuquén',
    '191': 'Credicoop',
    '259': 'Banco Tucumán',
    '268': 'Banco Tierra del Fuego',
    '285': 'Banco Macro',
    '315': 'Banco Córdoba',
    '322': 'Banco La Pampa'
  };

  // Algoritmo matemático oficial de CBU
  const validarCBU = (cbu) => {
    const raw = String(cbu).replace(/\D/g, '');
    if (raw.length !== 22) return false;
    
    // Validar bloque 1 (8 dígitos)
    const v1 = [7, 1, 3, 9, 7, 1, 3];
    let s1 = 0;
    for (let i = 0; i < 7; i++) {
      s1 += parseInt(raw[i]) * v1[i];
    }
    let digito1 = (10 - (s1 % 10)) % 10;
    if (digito1 !== parseInt(raw[7])) return false;

    // Validar bloque 2 (14 dígitos)
    const v2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];
    let s2 = 0;
    for (let i = 0; i < 13; i++) {
      s2 += parseInt(raw[i + 8]) * v2[i];
    }
    let digito2 = (10 - (s2 % 10)) % 10;
    if (digito2 !== parseInt(raw[21])) return false;

    return true;
  };

  // Detecta el nombre del banco
  const obtenerBanco = (cbu) => {
    const raw = String(cbu).replace(/\D/g, '');
    if (raw.length < 3) return 'Banco';
    const codigo = raw.substring(0, 3);
    return CATALOGO_BANCOS[codigo] || 'Entidad';
  };

  // Formatea estéticamente a CBU
  const formatearCBU = (cbu) => {
    const raw = String(cbu).replace(/\D/g, '');
    if (raw.length !== 22) return cbu;
    // Formato: XXXXXXXX - XXXXXXXXXXXXXX
    return `${raw.substring(0, 8)} ${raw.substring(8)}`;
  };

  // 1. REGISTRAR RENDERIZADOR DE CELDA PARA COLUMNAS LLAMADAS "cbu"
  api.ui.registerCellRenderer('cbu', (value) => {
    if (!value) return '<span style="opacity:0.3">—</span>';
    
    const esValido = validarCBU(value);
    const banco = obtenerBanco(value);
    const formateado = formatearCBU(value);

    if (esValido) {
      return `
        <div class="badge-cbu-valido">
          <div class="cbu-header-row">
            <span class="cbu-bank-tag">🏦 ${banco}</span>
            <span style="color:#10b981;font-size:10px;font-weight:bold">VALIDADO</span>
          </div>
          <span class="cbu-formatted-number">${formateado}</span>
        </div>
      `;
    } else {
      return `
        <span class="badge-cbu-invalido" title="CBU Inválido">
          <span style="font-size:12px">⚠️</span> CBU Inválido
        </span>
      `;
    }
  });

  // 2. REGISTRAR INTERCEPTORES ANTES DE LA INSERCIÓN PARA COLUMNAS "cbu"
  const inicializarInterceptores = async () => {
    try {
      const tablas = await api.data.getTablas();
      const listaTablas = Array.isArray(tablas) ? tablas : [];

      for (const t of listaTablas) {
        const nombreTabla = t.nombre_tabla || t;
        const campos = await api.data.getCampos(nombreTabla);
        const tieneCbu = campos.some(c => (c.Field || c.nombre || '').toLowerCase() === 'cbu');

        if (tieneCbu) {
          api.data.onBeforeInsert(nombreTabla, async (record) => {
            const campoClave = Object.keys(record).find(k => k.toLowerCase() === 'cbu') || 'cbu';
            const valorCbu = record[campoClave];

            if (valorCbu) {
              const esValido = validarCBU(valorCbu);
              if (!esValido) {
                throw new Error(`[Validador CBU] El CBU "${valorCbu}" ingresado no cumple con el algoritmo verificador oficial.`);
              }
              // Normalizar a cadena numérica de 22 dígitos antes de SQLite
              record[campoClave] = String(valorCbu).replace(/\D/g, '');
            }
            return record;
          });
          console.log(`[Validador CBU] Interceptor de integridad activado para tabla: "${nombreTabla}"`);
        }
      }
    } catch (e) {
      console.warn('[Validador CBU] Error al inicializar interceptores:', e);
    }
  };

  inicializarInterceptores();

  // 3. BOTÓN EN EL RIBBON (AUDITORÍA DE CUENTAS)
  api.ui.registerRibbonButton({
    id: `${PLUGIN_ID}-audit-btn`,
    label: 'Auditar CBUs',
    icon: 'account_balance',
    tooltip: 'Inspecciona y audita la validez de todos los CBUs en la tabla',
    action: async () => {
      const activeTab = document.querySelector('.desktop-tab-group .mdc-tab--active .tab-title');
      if (!activeTab) {
        api.env.showNotification('Por favor, abrí una tabla para auditar sus CBUs.', 'info');
        return;
      }

      const rawName = activeTab.textContent.trim().toLowerCase().split(' ').join('_');
      if (rawName.startsWith('res:')) {
        api.env.showNotification('Pestaña de búsqueda activa. Por favor abrí una tabla real.', 'info');
        return;
      }

      try {
        const campos = await api.data.getCampos(rawName);
        const campoCbu = campos.find(c => (c.Field || c.nombre || '').toLowerCase() === 'cbu');

        if (!campoCbu) {
          api.env.showNotification(`La tabla "${activeTab.textContent.trim()}" no posee columnas de CBU.`, 'warning');
          return;
        }

        const registros = await api.data.getContenido(rawName);
        let total = 0;
        let incorrectos = 0;

        registros.forEach((r) => {
          const val = r[campoCbu.Field || campoCbu.nombre];
          if (val) {
            total++;
            if (!validarCBU(val)) incorrectos++;
          }
        });

        if (incorrectos > 0) {
          api.env.showNotification(`Auditoría finalizada: Se detectaron ${incorrectos} CBUs inválidos de ${total} registros analizados.`, 'error');
        } else {
          api.env.showNotification(`Auditoría de CBU: Todas las cuentas (${total}) son correctas.`, 'success');
        }
      } catch (err) {
        api.env.showNotification('Ocurrió un error al intentar auditar la tabla.', 'error');
      }
    }
  });

  // Notificación de carga
  api.env.showNotification('🧩 Validador de CBU Bancario cargado correctamente', 'info');
  console.log('[Validador CBU] Plugin inicializado correctamente ✅');

})();

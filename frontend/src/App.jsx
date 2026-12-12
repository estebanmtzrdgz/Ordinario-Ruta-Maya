import { useCallback, useEffect, useMemo, useState } from 'react';

const API = (import.meta.env.VITE_API_URL || 'http://localhost:3000/api').replace(/\/$/, '');
const nav = [
  ['corrida', 'Programar corrida', '01'], ['cancelar', 'Cancelar corrida', '02'],
  ['conductor', 'Asignar conductor', '03'], ['anden', 'Reservar andén', '04'],
  ['boleto', 'Vender boleto', '05'], ['cambio', 'Cambiar asiento / tramo', '06'],
  ['equipaje', 'Documentar equipaje', '07'], ['estado', 'Actualizar equipaje', '08'],
];
const emptyLists = { rutas: [], corridas: [], conductores: [], andenes: [], autobuses: [], asientos: [], boletos: [], equipaje: [] };

async function request(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { error: raw || 'Respuesta no válida del servidor' }; }
  if (!response.ok) {
    const error = new Error(data.error || data.message || `Error HTTP ${response.status}`);
    error.status = response.status; error.data = data; throw error;
  }
  return data;
}
const asOptions = (items, label) => items.map(x => ({ value: x[label.value], label: label.text(x) }));
const stamp = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function Field({ label, children, hint }) { return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
function Select({ value, onChange, options, placeholder = 'Selecciona...' }) {
  return <select value={value} onChange={e => onChange(e.target.value)} required><option value="">{placeholder}</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}
function Input({ value, onChange, type = 'text', required = true, min, step, placeholder }) {
  return <input type={type} value={value} onChange={e => onChange(e.target.value)} required={required} min={min} step={step} placeholder={placeholder} />;
}
function App() {
  const [active, setActive] = useState('corrida');
  const [lists, setLists] = useState(emptyLists);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [result, setResult] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [form, setForm] = useState({});
  const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }));
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const names = Object.keys(emptyLists);
      const values = await Promise.all(names.map(n => request(`/${n}`)));
      setLists(Object.fromEntries(names.map((n, i) => [n, values[i]])));
      setConnected(true);
    } catch (e) { setConnected(false); setNotice({ type: 'error', text: `${e.message}. Verifica que la API esté activa en ${API}.` }); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);
  const update = (key, value) => set(key, value);
  const corridas = useMemo(() => lists.corridas, [lists.corridas]);
  const selected = nav.find(x => x[0] === active);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setNotice(null); setResult(null);
    try {
      let path = ''; let method = 'POST'; let body = {};
      const f = form;
      switch (active) {
        case 'corrida':
          path = '/corridas'; body = { id_ruta: +f.id_ruta, tipo_servicio: f.tipo_servicio, fecha_hora_salida_prog: f.salida, ...(f.llegada ? { fecha_hora_llegada_prog: f.llegada } : {}), ...(f.id_autobus ? { id_autobus: +f.id_autobus } : {}) }; break;
        case 'cancelar': path = `/corridas/${f.id_corrida}/cancelar`; method = 'PATCH'; break;
        case 'conductor': path = `/corridas/${f.id_corrida}/asignar-conductor`; body = { id_conductor: +f.id_conductor, rol: f.rol }; break;
        case 'anden': path = `/corridas/${f.id_corrida}/asignar-anden`; body = { id_anden: +f.id_anden, hora_inicio_prog: f.inicio, hora_fin_prog: f.fin }; break;
        case 'boleto': path = '/boletos'; body = { id_corrida: +f.id_corrida, id_asiento: +f.id_asiento, orden_escala_origen: +f.origen, orden_escala_destino: +f.destino, ...(f.id_pasajero ? { id_pasajero: +f.id_pasajero } : { nombre_pasajero: f.nombre_pasajero }), ...(f.descuento ? { descuento: f.descuento } : {}) }; break;
        case 'cambio': path = `/boletos/${f.id_boleto}/cambiar-asiento`; method = 'PATCH'; body = { ...(f.id_asiento ? { id_asiento: +f.id_asiento } : {}), ...(f.origen ? { orden_escala_origen: +f.origen } : {}), ...(f.destino ? { orden_escala_destino: +f.destino } : {}) }; break;
        case 'equipaje': path = `/boletos/${f.id_boleto}/equipaje`; body = { talon: f.talon, ...(f.descripcion ? { descripcion: f.descripcion } : {}), ...(f.peso ? { peso_kg: +f.peso } : {}) }; break;
        case 'estado': path = `/equipaje/${f.id_equipaje}/estado`; method = 'PATCH'; body = { estado: f.estado, ...(f.talon ? { talon: f.talon } : {}), ...(f.fecha_entrega ? { fecha_entrega: f.fecha_entrega } : {}), ...(f.observacion ? { observacion_estado: f.observacion } : {}) }; break;
        default: throw new Error('Operación no reconocida');
      }
      const data = await request(path, { method, ...(method !== 'PATCH' || Object.keys(body).length ? { body: JSON.stringify(body) } : {}) });
      setResult(data); setNotice({ type: 'success', text: 'Operación realizada correctamente.' }); setForm({}); setRefreshKey(k => k + 1);
    } catch (e) {
      setNotice({ type: 'error', text: e.data?.tipo === 'BLOQUEO_TRIGGER' ? `Bloqueo de trigger: ${e.message}` : e.message, code: e.data?.tipo || (e.status ? `HTTP ${e.status}` : 'ERROR') });
      setResult(e.data || null);
    } finally { setBusy(false); }
  };
  const corridaOptions = asOptions(corridas, { value: 'id_corrida', text: x => `#${x.id_corrida} · ${x.ruta} · ${x.estado}` });
  const asientoOptions = asOptions(lists.asientos, { value: 'id_asiento', text: x => `Asiento ${x.numero} · Autobús ${x.id_autobus} (#${x.id_asiento})` });
  const boletoOptions = asOptions(lists.boletos, { value: 'id_boleto', text: x => `Boleto #${x.id_boleto} · ${x.pasajero} · ${x.estado}` });
  const equipajeOptions = asOptions(lists.equipaje, { value: 'id_equipaje', text: x => `#${x.id_equipaje} · Talón ${x.talon} · ${x.estado}` });
  const routes = asOptions(lists.rutas, { value: 'id_ruta', text: x => x.nombre });
  const conductores = asOptions(lists.conductores, { value: 'id_conductor', text: x => `${x.nombre} · Lic. ${x.clase_licencia} · vence ${String(x.fecha_vencimiento_licencia).slice(0,10)}` });
  const andenes = asOptions(lists.andenes, { value: 'id_anden', text: x => `Andén ${x.numero} · ${x.ciudad} · cupo ${x.cupo_maximo}` });
  const buses = asOptions(lists.autobuses.filter(x => x.estado === 'OPERATIVO'), { value: 'id_autobus', text: x => `${x.placa} · ${x.licencia_requerida}` });
  const field = (label, key, type = 'text', opts = {}) => <Field label={label} hint={opts.hint}><Input type={type} value={form[key] || ''} onChange={v => update(key, v)} required={opts.required !== false} min={opts.min} step={opts.step} placeholder={opts.placeholder} /></Field>;
  const select = (label, key, options, hint) => <Field label={label} hint={hint}><Select value={form[key] || ''} onChange={v => update(key, v)} options={options} /></Field>;
  const corrSelect = () => select('Corrida', 'id_corrida', corridaOptions);
  const tramoFields = () => <div className="form-grid">{field('Orden de escala origen', 'origen', 'number', { min: 1 })}{field('Orden de escala destino', 'destino', 'number', { min: 2 })}</div>;
  const renderForm = () => {
    switch (active) {
      case 'corrida': return <><div className="form-grid">{select('Ruta', 'id_ruta', routes)}{select('Tipo de servicio', 'tipo_servicio', ['ECONOMICO','PRIMERA_CLASE','EJECUTIVO'].map(x => ({ value:x, label:x.replace('_',' ') })))}{field('Salida programada', 'salida', 'datetime-local')}{field('Llegada programada (opcional)', 'llegada', 'datetime-local', { required:false, hint:'Si se deja vacío, la API calcula la llegada estimada.'})}{select('Autobús (opcional)', 'id_autobus', buses)}</div></>;
      case 'cancelar': return <>{corrSelect()}<p className="hint-block">El trigger cancelará boletos activos, liberará conductor y autobús, cancelará andenes y marcará el equipaje para devolución.</p></>;
      case 'conductor': return <>{corrSelect()}<div className="form-grid">{select('Conductor', 'id_conductor', conductores)}{select('Rol', 'rol', [{value:'TITULAR',label:'Titular'},{value:'RELEVO',label:'Relevo'}])}</div><p className="hint-block">La base valida vigencia de licencia, traslapes y descanso mínimo de 8 horas.</p></>;
      case 'anden': return <>{corrSelect()}<div className="form-grid">{select('Andén', 'id_anden', andenes)}{field('Inicio programado', 'inicio', 'datetime-local')}{field('Fin programado', 'fin', 'datetime-local')}</div><p className="hint-block">El trigger revisa el cupo máximo del andén durante la ventana solicitada.</p></>;
      case 'boleto': return <>{corrSelect()}<div className="form-grid">{select('Asiento', 'id_asiento', asientoOptions)}{tramoFields()}{field('Nombre del pasajero (si no seleccionas ID)', 'nombre_pasajero', 'text', { required: !form.id_pasajero })}{field('ID de pasajero existente (opcional)', 'id_pasajero', 'number', { required:false, min:1 })}{select('Descuento (opcional)', 'descuento', [{value:'ESTUDIANTE',label:'Estudiante'},{value:'INAPAM',label:'INAPAM'},{value:'MENOR',label:'Menor'},{value:'VIAJE_REDONDO',label:'Viaje redondo'}])}</div><p className="hint-block">Puedes usar el mismo asiento en tramos que no se traslapen. La API calcula la tarifa y registra el cobro.</p></>;
      case 'cambio': return <>{select('Boleto activo', 'id_boleto', boletoOptions)}<div className="form-grid">{select('Nuevo asiento (opcional)', 'id_asiento', asientoOptions)}{field('Nuevo orden origen (opcional)', 'origen', 'number', { required:false, min:1 })}{field('Nuevo orden destino (opcional)', 'destino', 'number', { required:false, min:2 })}</div><p className="hint-block">Modifica el asiento, el tramo o ambos. El historial del boleto conserva el cambio.</p></>;
      case 'equipaje': return <>{select('Boleto', 'id_boleto', boletoOptions)}<div className="form-grid">{field('Talón único', 'talon')}{field('Descripción (opcional)', 'descripcion', 'text', { required:false })}{field('Peso en kg (opcional)', 'peso', 'number', { required:false, min:0.01, step:'0.01' })}</div></>;
      case 'estado': return <>{select('Pieza de equipaje', 'id_equipaje', equipajeOptions)}<div className="form-grid">{select('Nuevo estado', 'estado', ['EN_TRANSITO','DESCARGADO','ENTREGADO','DEVOLUCION_PENDIENTE'].map(x => ({value:x,label:x.replaceAll('_',' ')})))}{field('Talón para validar entrega (si aplica)', 'talon', 'text', { required:false })}{field('Fecha y hora de entrega (si aplica)', 'fecha_entrega', 'datetime-local', { required:false })}{field('Observación (opcional)', 'observacion', 'text', { required:false })}</div><p className="hint-block">Para ENTREGADO debes escribir el talón correcto y registrar fecha/hora. Si falta alguno, el trigger debe bloquear la actualización.</p></>;
      default: return null;
    }
  };
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark">RM</div><div><strong>RutaMaya</strong><small>Terminal de autobuses</small></div></div><div className="side-label">OPERACIONES</div><nav>{nav.map(([id, label, n]) => <button key={id} className={`nav-item ${active===id?'active':''}`} onClick={() => { setActive(id); setForm({}); setResult(null); setNotice(null); }}><span className="nav-number">{n}</span><span>{label}</span></button>)}</nav><div className="sidebar-bottom"><span className={`status-dot ${connected?'online':''}`}></span><span>{loading ? 'Conectando...' : connected ? 'API conectada' : 'API desconectada'}</span><button className="refresh" onClick={() => setRefreshKey(k=>k+1)} title="Actualizar catálogos">↻</button></div></aside>
    <main className="main"><header className="topbar"><div><div className="eyebrow">SISTEMA DE GESTIÓN INTEGRAL</div><h1>Panel de operaciones</h1></div><div className="top-right"><span className="api-label">API <b>{API}</b></span><span className="avatar">RM</span></div></header>
      <section className="welcome"><div><div className="eyebrow light">RUTAMAYA · ADMINISTRACIÓN</div><h2>Control operativo de la terminal</h2><p>Gestiona corridas, asientos, conductores, andenes y equipaje desde un solo lugar.</p></div><div className="welcome-icon">↗</div></section>
      <section className="stats"><div className="stat-card"><span>Rutas registradas</span><strong>{lists.rutas.length}</strong><small>Catálogo de rutas</small></div><div className="stat-card"><span>Corridas</span><strong>{lists.corridas.length}</strong><small>Viajes programados</small></div><div className="stat-card"><span>Conductores</span><strong>{lists.conductores.length}</strong><small>Personal registrado</small></div><div className="stat-card"><span>Boletos</span><strong>{lists.boletos.length}</strong><small>Registros de venta</small></div></section>
      <div className="workspace"><section className="operation-card"><div className="card-heading"><div><div className="eyebrow">OPERACIÓN {selected[2]}</div><h3>{selected[1]}</h3><p>Completa los datos para ejecutar la operación en la base de datos.</p></div><span className="step-pill">{selected[2]} / 08</span></div>
        {!connected && !loading && <div className="alert error">No hay conexión con la API. Inicia el servidor backend y vuelve a intentar.</div>}
        <form onSubmit={submit}>{renderForm()}<div className="form-actions"><button type="button" className="btn-secondary" onClick={() => {setForm({});setNotice(null);setResult(null);}}>Limpiar</button><button type="submit" className="btn-primary" disabled={busy || !connected}>{busy ? 'Procesando...' : 'Ejecutar operación'} <span>→</span></button></div></form>
        {notice && <div className={`alert ${notice.type}`}><div className="alert-title">{notice.type==='success'?'✓ Operación exitosa':'! '+(notice.code || 'No se pudo completar')}</div><div>{notice.text}</div></div>}
        {result && <div className="result-panel"><div className="result-head"><strong>Respuesta de la API</strong><button onClick={() => navigator.clipboard?.writeText(JSON.stringify(result,null,2))} type="button">Copiar JSON</button></div><pre>{JSON.stringify(result,null,2)}</pre></div>}
      </section>
      <aside className="info-card"><div className="info-icon">i</div><h3>Prueba los triggers</h3><p>Las reglas de integridad se ejecutan directamente en PostgreSQL. Si una operación viola una regla, la API mostrará el mensaje devuelto por el trigger.</p><div className="test-list"><div><b>Asientos</b><span>Vende un mismo asiento en tramos independientes y luego intenta un tramo traslapado.</span></div><div><b>Conductores</b><span>Prueba una licencia vencida o una asignación sin 8 horas de descanso.</span></div><div><b>Andenes</b><span>Reserva el mismo andén en horarios que superen su cupo.</span></div><div><b>Equipaje</b><span>Intenta entregar sin validar el talón y sin fecha de entrega.</span></div></div><div className="note">Los descuentos porcentuales configurados en la API son valores provisionales; confírmalos con las indicaciones del docente.</div></aside></div>
      <footer>RutaMaya · Proyecto ordinario de Administración de Bases de Datos <span>PostgreSQL · Express · React</span></footer>
    </main>
  </div>;
}
export default App;

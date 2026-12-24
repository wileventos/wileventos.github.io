// Acesso ao Firebase. Os testes trocam este módulo por uma nuvem falsa (window.__WIL_NUVEM_FALSA__).
export async function criarNuvem(config) {
  if (window.__WIL_NUVEM_FALSA__) return window.__WIL_NUVEM_FALSA__;
  const fb = await import('./vendor/firebase-wil.js');
  const app = fb.initializeApp(config);
  const auth = fb.getAuth(app);
  await fb.setPersistence(auth, fb.browserLocalPersistence);
  const db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentSingleTabManager() }) });
  const raiz = 'empresas/wil';
  const lista = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));
  return {
    entrar: (email, senha) => fb.signInWithEmailAndPassword(auth, email, senha),
    sair: () => fb.signOut(auth),
    aoMudarUsuario: (cb) => fb.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email } : null)),
    lerConfig: async (nome) => { const s = await fb.getDoc(fb.doc(db, `${raiz}/config/${nome}`)); return s.exists() ? s.data() : null; },
    ouvirEventos: (cb, erro) => fb.onSnapshot(fb.collection(db, `${raiz}/eventos`), s => cb(lista(s), s.metadata.fromCache), erro),
    ouvirLancamentosPendentes: (cb, erro) => fb.onSnapshot(fb.query(fb.collection(db, `${raiz}/lancamentos`), fb.where('importado', '==', false)), s => cb(lista(s)), erro),
    // Sem internet, a gravação fica na fila do aparelho: devolve o id na hora e a promessa "enviado" depois.
    lancarPagamento: (p) => { const ref = fb.doc(fb.collection(db, `${raiz}/lancamentos`)); return { id: ref.id, enviado: fb.setDoc(ref, { ...p, origem: 'celular', criadoPor: auth.currentUser.uid, criadoEm: new Date().toISOString(), importado: false }) }; },
    lerOrcamentoSite: async (codigo) => { const s = await fb.getDoc(fb.doc(db, `${raiz}/orcamentosSite/${codigo}`)); return s.exists() ? s.data() : null; },
    // Orçamentos do site e o que a equipe já fez com cada um (recebido pelo número ou "já falei com o cliente").
    ouvirOrcamentosSite: (desde, cb, erro) => fb.onSnapshot(fb.query(fb.collection(db, `${raiz}/orcamentosSite`), fb.where('criadoEm', '>=', desde)), s => cb(lista(s)), erro),
    ouvirStatusSite: (cb, erro) => fb.onSnapshot(fb.collection(db, `${raiz}/orcamentosSiteStatus`), s => cb(lista(s)), erro),
    marcarStatusSite: (codigo, estadoNovo) => fb.setDoc(fb.doc(db, `${raiz}/orcamentosSiteStatus/${codigo}`), { estado: estadoNovo, por: auth.currentUser.uid, em: new Date().toISOString() }, { merge: true }),
    salvarAvisos: (inscricao) => fb.setDoc(fb.doc(db, `${raiz}/avisos/${auth.currentUser.uid}`), { inscricao, em: new Date().toISOString(), aparelho: navigator.userAgent.slice(0, 120) }),
    pedirReserva: (p) => { const ref = fb.doc(fb.collection(db, `${raiz}/pedidos`)); return { id: ref.id, enviado: fb.setDoc(ref, { ...p, criadoPor: auth.currentUser.uid, criadoEm: new Date().toISOString(), importado: false }) }; }
  };
}

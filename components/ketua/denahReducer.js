function buatIdSementara() {
  return `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function batasiAngka(nilai, min, max) {
  return Math.min(Math.max(Number(nilai) || 0, min), max);
}

function bulatkan2Desimal(angka) {
  return Math.round(angka * 100) / 100;
}

export function cekTabrakan(a, b) {
  const tol = 0.1;
  return !(
    a.x_pct + a.w_pct - tol <= b.x_pct ||
    b.x_pct + b.w_pct - tol <= a.x_pct ||
    a.y_pct + a.h_pct - tol <= b.y_pct ||
    b.y_pct + b.h_pct - tol <= a.y_pct
  );
}

export function validasiBooths(booths) {
  const idBertumpuk = new Set();
  const idKeluarBatas = new Set();
  const idKodeKembar = new Set();
  const mapKode = new Map();

  for (let i = 0; i < booths.length; i++) {
    const b = booths[i];

    if (
      b.x_pct < 0 ||
      b.y_pct < 0 ||
      b.w_pct <= 0 ||
      b.h_pct <= 0 ||
      b.x_pct + b.w_pct > 100.01 ||
      b.y_pct + b.h_pct > 100.01
    ) {
      idKeluarBatas.add(b.id);
    }

    const kodeNorm = (b.code || '').trim().toUpperCase();
    if (!kodeNorm) {
      idKodeKembar.add(b.id);
    } else if (mapKode.has(kodeNorm)) {
      idKodeKembar.add(b.id);
      idKodeKembar.add(mapKode.get(kodeNorm));
    } else {
      mapKode.set(kodeNorm, b.id);
    }

    for (let j = i + 1; j < booths.length; j++) {
      if (cekTabrakan(b, booths[j])) {
        idBertumpuk.add(b.id);
        idBertumpuk.add(booths[j].id);
      }
    }
  }

  return {
    idBertumpuk,
    idKeluarBatas,
    idKodeKembar,
    adaError:
      idBertumpuk.size > 0 || idKeluarBatas.size > 0 || idKodeKembar.size > 0,
  };
}

function buatKodeOtomatis(booths) {
  const kodeTerpakai = new Set(
    booths.map((b) => (b.code || '').trim().toUpperCase())
  );
  let nomor = booths.length + 1;
  while (kodeTerpakai.has(`A${nomor}`)) {
    nomor++;
  }
  return `A${nomor}`;
}

export function buatStateAwalDenah(boothsAwal = []) {
  const normalisasi = (boothsAwal || []).map((b) => {
    const pendingCount = Number(b.pending_count || 0);
    const isBooked = Boolean(b.is_booked);
    return {
      ...b,
      id: b.id || buatIdSementara(),
      code: b.code || '',
      x_pct: Number(b.x_pct) || 0,
      y_pct: Number(b.y_pct) || 0,
      w_pct: Number(b.w_pct) || 8,
      h_pct: Number(b.h_pct) || 8,
      price: Number(b.price) || 0,
      facilities: Array.isArray(b.facilities) ? b.facilities : [],
      status: b.status || 'available',
      pending_count: pendingCount,
      pending_apps: Array.isArray(b.pending_apps) ? b.pending_apps : [],
      is_booked: isBooked,
      tenant_info: b.tenant_info || null,
      locked: Boolean(b.locked || isBooked || pendingCount > 0),
    };
  });

  return {
    past: [],
    present: normalisasi,
    future: [],
    selectedId: normalisasi[0]?.id || null,
    dirty: false,
  };
}

function simpanKeRiwayat(state, presentBaru, selectedIdBaru = state.selectedId) {
  return {
    ...state,
    past: [...state.past.slice(-29), state.present],
    present: presentBaru,
    future: [],
    selectedId: selectedIdBaru,
    dirty: true,
  };
}

export function denahReducer(state, action) {
  switch (action.type) {
    case 'RESET_DARI_SERVER': {
      return buatStateAwalDenah(action.booths);
    }

    case 'PILIH_BOOTH': {
      return {
        ...state,
        selectedId: action.id,
      };
    }

    case 'TAMBAH_BOOTH': {
      const idBaru = buatIdSementara();
      const offset = (state.present.length % 6) * 3;
      const boothBaru = {
        id: idBaru,
        code: action.code || buatKodeOtomatis(state.present),
        x_pct: bulatkan2Desimal(batasiAngka(action.x_pct ?? 10 + offset, 0, 90)),
        y_pct: bulatkan2Desimal(batasiAngka(action.y_pct ?? 10 + offset, 0, 90)),
        w_pct: bulatkan2Desimal(batasiAngka(action.w_pct ?? 10, 2, 100)),
        h_pct: bulatkan2Desimal(batasiAngka(action.h_pct ?? 10, 2, 100)),
        price: Number(action.price) || 250000,
        facilities: action.facilities || ['Listrik 450W', '1 Meja & 2 Kursi'],
        status: 'available',
        pending_count: 0,
        pending_apps: [],
        is_booked: false,
        tenant_info: null,
        locked: false,
      };
      return simpanKeRiwayat(state, [...state.present, boothBaru], idBaru);
    }

    case 'UBAH_POSISI_UKURAN': {
      const { id, x_pct, y_pct, w_pct, h_pct } = action;
      const presentBaru = state.present.map((b) => {
        if (b.id !== id || b.locked) return b;
        const lebar = bulatkan2Desimal(
          batasiAngka(w_pct ?? b.w_pct, 2, 100)
        );
        const tinggi = bulatkan2Desimal(
          batasiAngka(h_pct ?? b.h_pct, 2, 100)
        );
        const x = bulatkan2Desimal(
          batasiAngka(x_pct ?? b.x_pct, 0, 100 - lebar)
        );
        const y = bulatkan2Desimal(
          batasiAngka(y_pct ?? b.y_pct, 0, 100 - tinggi)
        );
        return { ...b, x_pct: x, y_pct: y, w_pct: lebar, h_pct: tinggi };
      });
      return simpanKeRiwayat(state, presentBaru, id);
    }

    case 'PRATINJAU_POSISI_UKURAN': {
      const { id, x_pct, y_pct, w_pct, h_pct } = action;
      const presentBaru = state.present.map((b) => {
        if (b.id !== id || b.locked) return b;
        const lebar = bulatkan2Desimal(
          batasiAngka(w_pct ?? b.w_pct, 2, 100)
        );
        const tinggi = bulatkan2Desimal(
          batasiAngka(h_pct ?? b.h_pct, 2, 100)
        );
        const x = bulatkan2Desimal(
          batasiAngka(x_pct ?? b.x_pct, 0, 100 - lebar)
        );
        const y = bulatkan2Desimal(
          batasiAngka(y_pct ?? b.y_pct, 0, 100 - tinggi)
        );
        return { ...b, x_pct: x, y_pct: y, w_pct: lebar, h_pct: tinggi };
      });
      return { ...state, present: presentBaru };
    }

    case 'UBAH_ATRIBUT_BOOTH': {
      const { id, perubahan } = action;
      const presentBaru = state.present.map((b) => {
        if (b.id !== id) return b;
        return { ...b, ...perubahan };
      });
      return simpanKeRiwayat(state, presentBaru, id);
    }

    case 'HAPUS_BOOTH': {
      const target = state.present.find((b) => b.id === action.id);
      if (!target || target.locked) return state;

      const presentBaru = state.present.filter((b) => b.id !== action.id);
      const selectedBaru =
        state.selectedId === action.id
          ? presentBaru[0]?.id || null
          : state.selectedId;
      return simpanKeRiwayat(state, presentBaru, selectedBaru);
    }

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const sebelumnya = state.past[state.past.length - 1];
      const sisaPast = state.past.slice(0, -1);
      return {
        ...state,
        past: sisaPast,
        present: sebelumnya,
        future: [state.present, ...state.future],
        dirty: true,
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const berikutnya = state.future[0];
      const sisaFuture = state.future.slice(1);
      return {
        ...state,
        past: [...state.past, state.present],
        present: berikutnya,
        future: sisaFuture,
        dirty: true,
      };
    }

    case 'TANDAI_TERSIMPAN': {
      return {
        ...state,
        dirty: false,
      };
    }

    default:
      return state;
  }
}
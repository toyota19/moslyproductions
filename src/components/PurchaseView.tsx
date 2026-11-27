import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Flame,
  ImagePlus,
  Loader2,
  Mail,
  Minus,
  Music2,
  Plus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  Upload,
  Users,
  Volume2,
} from 'lucide-react';
import {
  EVENT_LOGO_URL,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS_BY_CURRENCY,
  PaymentCurrency,
  PaymentMethod,
  TicketZone,
  ZONE_PRICING,
} from '../types';
import { apiUrl, safeParseJson } from '../utils/api';

const HERO_IMAGE = '/src/assets/images/hero_club_atmosphere_1794972877352.jpg';
const ZONE_IMAGES: Record<TicketZone, string> = {
  general: '/src/assets/images/zone_general_floor_1794972877912.jpg',
  vip: '/src/assets/images/zone_vip_lounge_1794972878404.jpg',
  box_individual: '/src/assets/images/zone_vip_lounge_1794972878404.jpg',
  mesa_box_6: '/src/assets/images/hero_club_atmosphere_1794972877352.jpg',
};

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const DEFAULT_ZONE_TIPO_IDS: Record<TicketZone, number> = {
  general: 5,
  vip: 6,
  box_individual: 11,
  mesa_box_6: 12,
};

function mapMetodoPagoLaravel(method: PaymentMethod): 'Pago Móvil' | 'Transferencia' | 'Zelle' {
  if (method === 'pago_movil') return 'Pago Móvil';
  if (method === 'transferencia_bs' || method === 'transferencia_usd') return 'Transferencia';
  return 'Zelle';
}

interface ConfirmedOrderSummary {
  id: string | number;
  buyer_name: string;
  buyer_email: string;
  zone: TicketZone;
  people_count: number;
  amount: number;
  currency: PaymentCurrency;
  payment_method: PaymentMethod;
  status: string;
  mensaje?: string;
}

interface PurchaseViewProps {
  selectedZone: TicketZone;
  onSelectZone: (zone: TicketZone) => void;
  formSectionRef: React.RefObject<HTMLDivElement | null>;
}

async function prepareReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('El archivo está vacío.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('La imagen seleccionada no es válida.'));
      img.onload = () => {
        const maxDim = 1400;
        const needsResize = img.width > maxDim || img.height > maxDim || file.size > 750_000;
        if (!needsResize) {
          resolve(dataUrl);
          return;
        }

        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const PurchaseView: React.FC<PurchaseViewProps> = ({
  selectedZone,
  onSelectZone,
  formSectionRef,
}) => {
  const [currency, setCurrency] = useState<PaymentCurrency>('USD');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('zelle');
  const [ticketQuantity, setTicketQuantity] = useState<number>(1);
  const [buyerName, setBuyerName] = useState('');
  const [buyerCedula, setBuyerCedula] = useState('');
  const [buyerBirthDate, setBuyerBirthDate] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  // Casilla de Aviso Legal Obligatoria (+18 años y cédula laminada)
  const [acceptedAgeTerms, setAcceptedAgeTerms] = useState(false);
  // Errores por campo (422 Laravel): permite mostrar el mensaje exacto junto a su input
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [receiptFilename, setReceiptFilename] = useState<string>('');
  const [tipoEntradaIds, setTipoEntradaIds] = useState<Record<TicketZone, number>>(
    DEFAULT_ZONE_TIPO_IDS,
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrderSummary | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [zoneImgFailed, setZoneImgFailed] = useState<Record<TicketZone, boolean>>({
    general: false,
    vip: false,
    box_individual: false,
    mesa_box_6: false,
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeZoneMeta = ZONE_PRICING[selectedZone];
  const availableMethods = PAYMENT_METHODS_BY_CURRENCY[currency];
  const activeMethodDetail =
    availableMethods.find((m) => m.id === paymentMethod) ?? availableMethods[0];

  const totalCalculated = activeZoneMeta.price * ticketQuantity;

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    let active = true;
    fetch(apiUrl('/eventos/activo'), { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.data?.tipos_entrada) return;
        const mapped: Record<TicketZone, number> = { ...DEFAULT_ZONE_TIPO_IDS };
        for (const item of json.data.tipos_entrada as Array<{ id: number; nombre: string }>) {
          const n = item.nombre.toLowerCase();
          if (n.includes('general')) mapped.general = item.id;
          else if (n.includes('vip')) mapped.vip = item.id;
          else if (n.includes('mesa') || n.includes('box 6') || n.includes('x6')) {
            mapped.mesa_box_6 = item.id;
          } else if (n.includes('box')) mapped.box_individual = item.id;
        }
        setTipoEntradaIds(mapped);
      })
      .catch(() => {
        // Mantiene IDs por defecto si no hay conexión al cargar catálogo
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCurrencyChange = (nextCurrency: PaymentCurrency) => {
    setCurrency(nextCurrency);
    const firstMethod = PAYMENT_METHODS_BY_CURRENCY[nextCurrency][0].id;
    setPaymentMethod(firstMethod);
    setConfirmedOrder(null);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);

    if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
      setErrorMsg('Solo se permiten imágenes en formato JPG, PNG o WEBP.');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg('El comprobante supera el límite máximo de 5 MB.');
      return;
    }

    try {
      setIsProcessingImage(true);
      const processed = await prepareReceiptImage(file);
      setReceiptFile(file);
      setReceiptDataUrl(processed);
      setReceiptFilename(file.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo procesar la imagen.');
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleCopyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});

    // ── Validaciones de cliente (antes de enviar al servidor) ──────────────

    if (buyerName.trim().length < 2) {
      setErrorMsg('Ingresa tu nombre completo.');
      return;
    }

    // Formato de cédula: V-/E-/P- + dígitos, o solo dígitos (asume venezolana)
    const cedulaClean = buyerCedula.trim().toUpperCase().replace(/[\s.]/g, '');
    const cedulaRegex = /^(V|E|P)-?\d{6,9}$|^\d{6,8}$/;
    if (!cedulaRegex.test(cedulaClean)) {
      setFieldErrors({ cedula: 'Formato inválido. Usa V-12345678, E-12345678 o P-123456 (pasaporte).' });
      setErrorMsg('Verifica el formato de tu documento de identidad.');
      return;
    }

    // Validar numeración de cédula venezolana (rango mayoría de edad)
    if (/^V-?\d+$/.test(cedulaClean)) {
      const numStr = cedulaClean.replace(/^V-?/, '');
      const num = parseInt(numStr, 10);
      if (num < 1_000_000) {
        setFieldErrors({ cedula: 'La numeración de cédula venezolana no es válida.' });
        setErrorMsg('Verifica el número de tu cédula venezolana.');
        return;
      }
      if (num > 33_500_000) {
        setFieldErrors({ cedula: 'La cédula ingresada corresponde a un rango de menores de edad. El evento MOSLY es exclusivo para mayores de 18 años.' });
        setErrorMsg('Solo se permiten cédulas de mayores de 18 años.');
        return;
      }
    }

    // Validar fecha de nacimiento y mayoría de edad
    if (!buyerBirthDate) {
      setFieldErrors({ fecha_nacimiento: 'Ingresa tu fecha de nacimiento.' });
      setErrorMsg('La fecha de nacimiento es requerida.');
      return;
    }
    const birthMs = new Date(buyerBirthDate).getTime();
    if (isNaN(birthMs)) {
      setFieldErrors({ fecha_nacimiento: 'La fecha de nacimiento no tiene un formato válido.' });
      setErrorMsg('Fecha de nacimiento inválida.');
      return;
    }
    const today = new Date();
    const age18Limit = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate());
    if (new Date(buyerBirthDate) > age18Limit) {
      setFieldErrors({ fecha_nacimiento: 'El evento MOSLY es exclusivo para mayores de 18 años.' });
      setErrorMsg('Debes ser mayor de 18 años para comprar entradas.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail.trim())) {
      setFieldErrors({ correo: 'Ingresa un correo electrónico válido.' });
      setErrorMsg('Verifica tu correo electrónico.');
      return;
    }

    if (buyerPhone.trim().length < 7) {
      setErrorMsg('Ingresa un teléfono de contacto válido.');
      return;
    }

    if (paymentRef.trim().length < 3) {
      setFieldErrors({ referencia: 'El número de referencia debe tener al menos 3 caracteres.' });
      setErrorMsg('Ingresa el número de referencia de pago.');
      return;
    }

    if (!receiptFile) {
      setFieldErrors({ comprobante: 'Adjunta la imagen de tu comprobante de pago.' });
      setErrorMsg('Debes adjuntar el comprobante de pago.');
      return;
    }

    if (!acceptedAgeTerms) {
      setFieldErrors({ acepta_terminos_edad: 'Debes aceptar los términos y condiciones de mayoría de edad para continuar.' });
      setErrorMsg('Debes declarar ser mayor de 18 años y aceptar presentar tu cédula en puerta.');
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('nombre', buyerName.trim());
      formData.append('cedula', cedulaClean.includes('-') ? cedulaClean : cedulaClean);
      formData.append('fecha_nacimiento', buyerBirthDate);
      formData.append('acepta_terminos_edad', '1');
      formData.append('correo', buyerEmail.trim().toLowerCase());
      formData.append('telefono', buyerPhone.trim());
      formData.append('metodo_pago', mapMetodoPagoLaravel(activeMethodDetail.id));
      formData.append('moneda', currency);
      formData.append('referencia', paymentRef.trim());
      formData.append('comprobante', receiptFile);
      formData.append('entradas[0][tipo_entrada_id]', String(tipoEntradaIds[selectedZone]));
      formData.append('entradas[0][cantidad]', String(ticketQuantity));

      const response = await fetch(apiUrl('/ordenes'), {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: formData,
      });

      const payload = await safeParseJson<{
        data?: { id?: number | string; estado?: string; mensaje?: string };
        message?: string;
        error?: string;
        errors?: Record<string, string[]>;
      }>(response);

      // Extrae errores de campo del 422 de Laravel y los muestra junto a su input
      if (response.status === 422 && payload?.errors) {
        const mapped: Record<string, string> = {};
        for (const [field, msgs] of Object.entries(payload.errors)) {
          mapped[field] = Array.isArray(msgs) ? msgs[0] : String(msgs);
        }
        setFieldErrors(mapped);
        // Mensaje principal: el primer error visible
        const firstMsg = Object.values(mapped)[0] ?? payload?.message ?? 'Verifica los datos ingresados.';
        throw new Error(firstMsg);
      }

      if (!response.ok || !payload?.data) {
        throw new Error(
          payload?.message ??
            payload?.error ??
            'No se pudo completar tu solicitud. Verifica los datos e intenta nuevamente.',
        );
      }

      setConfirmedOrder({
        id: payload.data.id ?? '',
        buyer_name: buyerName.trim(),
        buyer_email: buyerEmail.trim(),
        zone: selectedZone,
        people_count: activeZoneMeta.peopleCount * ticketQuantity,
        amount: totalCalculated,
        currency,
        payment_method: activeMethodDetail.id,
        status: payload.data.estado ?? 'pendiente',
        mensaje: payload.data.mensaje,
      });

      setBuyerName('');
      setBuyerCedula('');
      setBuyerBirthDate('');
      setBuyerEmail('');
      setBuyerPhone('');
      setPaymentRef('');
      setReceiptFile(null);
      setReceiptDataUrl(null);
      setReceiptFilename('');
      setAcceptedAgeTerms(false);
      setFieldErrors({});
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No pudimos conectar en este momento. Intenta nuevamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#09090B] text-zinc-100 selection:bg-amber-500 selection:text-zinc-950">
      {/* ========================================================
          SECCIÓN 1: HERO / PROPAGANDA DISCOTECA MOSLY (#inicio)
          ======================================================== */}
      <section
        id="inicio"
        className="relative min-h-[85vh] sm:min-h-[90vh] flex items-center justify-center overflow-hidden border-b border-white/10"
      >
        {/* Background Image & Atmospheric Overlays */}
        <div className="absolute inset-0 bg-[#09090B]">
          {!heroImgFailed ? (
            <img
              src={HERO_IMAGE}
              alt="MOSLY Discoteca y Experiencia Nocturna"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="h-full w-full object-cover object-center opacity-45 scale-105 transition-transform duration-1000 ease-out"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-950 via-[#121217] to-[#09090B]">
              <Music2 className="h-16 w-16 text-amber-500/30" />
            </div>
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/75 to-[#09090B]/40"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(245,158,11,0.15),transparent_65%)]"
          />
        </div>

        {/* Hero Content Container */}
        <div className="relative z-10 mx-auto max-w-7xl px-4 py-16 sm:py-24 sm:px-6 lg:px-8 text-center flex flex-col items-center">
          {/* Eyebrow / Club Badge */}
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400 backdrop-blur-md mb-6">
            <Sparkles className="h-3.5 w-3.5 text-amber-400 animate-pulse" />
            <span>Experiencia Nocturna Exclusiva · Discoteca MOSLY</span>
          </div>

          {/* Logo Showcase */}
          <div className="mb-4">
            {!logoImgFailed ? (
              <img
                src={EVENT_LOGO_URL}
                alt="MOSLY"
                onError={() => setLogoImgFailed(true)}
                className="h-14 sm:h-20 w-auto object-contain mix-blend-screen drop-shadow-[0_0_25px_rgba(245,158,11,0.35)]"
              />
            ) : (
              <span className="font-display text-4xl sm:text-6xl font-black tracking-[0.25em] text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-yellow-200 to-amber-500">
                MOSLY
              </span>
            )}
          </div>

          {/* Main Headline */}
          <h1 className="max-w-4xl font-display text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-zinc-50 leading-[1.15] [text-wrap:balance]">
            Vive el Sonido. Siente el Club.{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500">
              Asegura tu Noche.
            </span>
          </h1>

          {/* Subtitle / Persuasive Propaganda */}
          <p className="mt-5 max-w-2xl text-sm sm:text-lg text-zinc-300 leading-relaxed font-normal">
            La pista más vibrante de la ciudad con acústica de alta definición, show láser 360°,
            coctelería de autor y sectores VIP diseñados para los más exigentes. Adquiere tu pase
            digital directo en taquilla y accede sin filas.
          </p>

          {/* Event Coordinate Pills */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm text-zinc-200">
            <span className="rounded-lg border border-white/10 bg-[#111114]/80 px-3.5 py-1.5 backdrop-blur-sm">
              🗓️ <strong>Sábado 21 Noviembre</strong>
            </span>
            <span className="rounded-lg border border-white/10 bg-[#111114]/80 px-3.5 py-1.5 backdrop-blur-sm">
              🕚 <strong>23:00 — 06:00 AM</strong>
            </span>
            <span className="rounded-lg border border-white/10 bg-[#111114]/80 px-3.5 py-1.5 backdrop-blur-sm">
              📍 <strong>Pistas & Salones VIP MOSLY</strong>
            </span>
            <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-emerald-300 font-medium backdrop-blur-sm">
              ⚡ <strong>Pase QR con Acceso Inmediato</strong>
            </span>
          </div>

          {/* Action CTAs */}
          <div className="mt-9 flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => scrollToSection('entradas')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 px-8 py-4 text-sm font-bold text-zinc-950 shadow-[0_0_30px_rgba(245,158,11,0.35)] transition-all duration-200 hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <Ticket className="h-4 w-4" />
              <span>Comprar Entradas / Reservar Ahora</span>
              <ArrowDown className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('pasarela')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-4 text-sm font-semibold text-zinc-200 backdrop-blur-sm transition-all duration-200 hover:bg-white/10 hover:border-white/30"
            >
              <CreditCard className="h-4 w-4 text-amber-400" />
              <span>Ver Cuentas de Pago</span>
            </button>
          </div>

          {/* 4 Feature Pillars (VIP Experience Badges) */}
          <div className="mt-14 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 w-full text-left">
            <div className="rounded-xl border border-white/10 bg-[#111114]/85 p-4 backdrop-blur-sm">
              <Volume2 className="h-5 w-5 text-amber-400 mb-2" />
              <div className="text-xs font-bold text-zinc-100 uppercase tracking-wider">
                Audio Line Array
              </div>
              <p className="mt-1 text-[11px] text-zinc-400 leading-snug">
                Potencia y nitidez acústica calibrada en todo el recinto.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#111114]/85 p-4 backdrop-blur-sm">
              <Flame className="h-5 w-5 text-amber-400 mb-2" />
              <div className="text-xs font-bold text-zinc-100 uppercase tracking-wider">
                Show Láser & Visuales
              </div>
              <p className="mt-1 text-[11px] text-zinc-400 leading-snug">
                Pantallas LED, efectos criogénicos e iluminación inmersiva.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#111114]/85 p-4 backdrop-blur-sm">
              <Sparkles className="h-5 w-5 text-amber-400 mb-2" />
              <div className="text-xs font-bold text-zinc-100 uppercase tracking-wider">
                Coctelería & Barras VIP
              </div>
              <p className="mt-1 text-[11px] text-zinc-400 leading-snug">
                Atención dedicada a la mesa y licores premium de importación.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#111114]/85 p-4 backdrop-blur-sm">
              <ShieldCheck className="h-5 w-5 text-amber-400 mb-2" />
              <div className="text-xs font-bold text-zinc-100 uppercase tracking-wider">
                Acceso Digital Seguro
              </div>
              <p className="mt-1 text-[11px] text-zinc-400 leading-snug">
                Pase nominal firmado con código QR de uso único.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          SECCIÓN 2: SELECCIÓN DE ENTRADAS Y ZONAS (#entradas)
          ======================================================== */}
      <section id="entradas" className="scroll-mt-20 py-16 sm:py-20 border-b border-white/10 bg-[#09090B]">
        <div id="zonas" className="sr-only" aria-hidden="true" />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Section Header */}
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-white/10 pb-6">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-widest mb-1.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-zinc-950 text-[11px] font-bold">
                  1
                </span>
                <span>Paso 1 · Zonas y Entradas</span>
              </div>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-zinc-50 tracking-tight">
                Elige tu Sector & Nivel de Experiencia
              </h2>
              <p className="mt-1.5 text-xs sm:text-sm text-zinc-400 max-w-2xl">
                Selecciona la zona que mejor se adapte a tu noche. Cada entrada incluye un código QR nominal único para ingreso en puerta.
              </p>
            </div>

            {/* Quantity Selector Inline */}
            <div className="flex items-center gap-3 bg-[#111114] border border-white/15 rounded-xl px-4 py-2 self-start md:self-auto">
              <span className="text-xs font-medium text-zinc-300">Cantidad de pases:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Disminuir cantidad"
                  disabled={ticketQuantity <= 1}
                  onClick={() => setTicketQuantity((prev) => Math.max(1, prev - 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 transition-colors"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono text-sm font-bold text-amber-400 w-5 text-center">
                  {ticketQuantity}
                </span>
                <button
                  type="button"
                  aria-label="Aumentar cantidad"
                  disabled={ticketQuantity >= 10}
                  onClick={() => setTicketQuantity((prev) => Math.min(10, prev + 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* 4 Zone Cards Grid */}
          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {(['general', 'vip', 'box_individual', 'mesa_box_6'] as TicketZone[]).map((zoneKey) => {
              const info = ZONE_PRICING[zoneKey];
              const isSelected = selectedZone === zoneKey;
              return (
                <div
                  key={zoneKey}
                  onClick={() => {
                    onSelectZone(zoneKey);
                    setConfirmedOrder(null);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectZone(zoneKey);
                      setConfirmedOrder(null);
                    }
                  }}
                  className={`group relative flex flex-col justify-between rounded-2xl border transition-all duration-200 overflow-hidden text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                    isSelected
                      ? 'border-amber-500 bg-[#15151a] shadow-[0_0_30px_rgba(245,158,11,0.22)] scale-[1.01]'
                      : 'border-white/10 bg-[#111114] hover:border-white/25 hover:-translate-y-1'
                  }`}
                >
                  {/* Top Image Preview */}
                  <div>
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-900">
                      {!zoneImgFailed[zoneKey] ? (
                        <img
                          src={ZONE_IMAGES[zoneKey]}
                          alt={info.label}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setZoneImgFailed((prev) => ({ ...prev, [zoneKey]: true }))
                          }
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-600">
                          <Music2 className="h-8 w-8" />
                        </div>
                      )}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-[#111114] via-transparent to-transparent"
                      />
                      {isSelected && (
                        <span className="absolute top-3 right-3 rounded-full bg-amber-500 px-3 py-1 text-[11px] font-bold text-zinc-950 uppercase tracking-wider shadow-md">
                          Seleccionada
                        </span>
                      )}
                    </div>

                    {/* Zone Info & Pricing */}
                    <div className="p-5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                          <Users className="h-3.5 w-3.5 text-amber-500" />
                          <span>{info.capacityNote}</span>
                        </span>
                        <div className="text-right">
                          <span className="font-mono text-2xl font-bold tabular-nums text-amber-400">
                            ${info.price}
                          </span>
                          <span className="text-[10px] text-zinc-500 ml-1">USD</span>
                        </div>
                      </div>

                      <h3 className="mt-1 font-display text-lg font-bold text-zinc-50">
                        {info.label}
                      </h3>
                      <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                        {info.subtitle}
                      </p>

                      {/* Perks */}
                      <ul className="mt-4 space-y-2 border-t border-white/10 pt-4 text-xs text-zinc-300">
                        {info.perks.map((perk) => (
                          <li key={perk} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                            <span className="leading-tight">{perk}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Select Trigger */}
                  <div className="p-5 pt-0">
                    <div
                      className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition-colors border ${
                        isSelected
                          ? 'bg-amber-500 text-zinc-950 border-amber-500'
                          : 'border-white/15 bg-zinc-900 text-zinc-300 group-hover:bg-zinc-800'
                      }`}
                    >
                      {isSelected ? (
                        <>
                          <Check className="h-4 w-4 font-bold" />
                          <span>Zona Elegida</span>
                        </>
                      ) : (
                        <span>Seleccionar esta Zona</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Section Footer: Selection Confirmation Bar */}
          <div className="mt-10 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-[#111114] to-amber-500/10 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <div className="text-xs text-zinc-400 uppercase tracking-wider">
                Resumen de selección actual:
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold text-zinc-100 flex flex-wrap items-center gap-2">
                <span className="text-amber-400">{activeZoneMeta.label}</span>
                <span className="text-zinc-500">·</span>
                <span>
                  {ticketQuantity} {ticketQuantity === 1 ? 'entrada' : 'entradas'}
                </span>
                <span className="text-zinc-500">·</span>
                <span className="font-mono text-xl font-bold text-amber-400">
                  Total: ${totalCalculated} USD
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => scrollToSection('pasarela')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-xs sm:text-sm font-bold text-zinc-950 hover:bg-amber-400 transition-colors shadow-md shadow-amber-500/20"
            >
              <span>Continuar a Métodos de Pago</span>
              <ArrowDown className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* ========================================================
          SECCIÓN 3: PASARELA Y DATOS DE PAGO (#pasarela)
          ======================================================== */}
      <section id="pasarela" className="scroll-mt-20 py-16 sm:py-20 border-b border-white/10 bg-[#0c0c10]">
        <div id="pagos" className="sr-only" aria-hidden="true" />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Section Header */}
          <div className="border-b border-white/10 pb-6">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-widest mb-1.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-zinc-950 text-[11px] font-bold">
                2
              </span>
              <span>Paso 2 · Cuentas Destino</span>
            </div>
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-zinc-50 tracking-tight">
              Pasarela de Pago & Cuentas Oficiales
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm text-zinc-400 max-w-2xl">
              Selecciona tu moneda de preferencia, transfiere el importe exacto a nuestras cuentas autorizadas y guarda tu comprobante.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 7 cols: Currency & Methods selector */}
            <div className="lg:col-span-7 space-y-6">
              {/* Currency Toggle */}
              <div className="rounded-2xl border border-white/10 bg-[#111114] p-5">
                <span className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider mb-3">
                  Selecciona la moneda de pago:
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleCurrencyChange('USD')}
                    className={`flex items-center justify-center gap-2 rounded-xl py-3.5 px-4 text-xs sm:text-sm font-bold transition-all ${
                      currency === 'USD'
                        ? 'bg-amber-500 text-zinc-950 shadow-lg shadow-amber-500/25 scale-[1.01]'
                        : 'border border-white/10 bg-[#09090B] text-zinc-400 hover:text-zinc-100 hover:border-white/25'
                    }`}
                  >
                    <span>Dólares (USD $)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCurrencyChange('BS')}
                    className={`flex items-center justify-center gap-2 rounded-xl py-3.5 px-4 text-xs sm:text-sm font-bold transition-all ${
                      currency === 'BS'
                        ? 'bg-amber-500 text-zinc-950 shadow-lg shadow-amber-500/25 scale-[1.01]'
                        : 'border border-white/10 bg-[#09090B] text-zinc-400 hover:text-zinc-100 hover:border-white/25'
                    }`}
                  >
                    <span>Bolívares (VES / Bs)</span>
                  </button>
                </div>
              </div>

              {/* Methods Tabs */}
              <div className="rounded-2xl border border-white/10 bg-[#111114] p-5">
                <span className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider mb-3">
                  Canales disponibles en {currency === 'USD' ? 'Dólares' : 'Bolívares'}:
                </span>
                <div
                  className={`grid gap-2.5 ${
                    availableMethods.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
                  }`}
                >
                  {availableMethods.map((method) => {
                    const isMethodActive = activeMethodDetail.id === method.id;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(method.id);
                          setConfirmedOrder(null);
                        }}
                        className={`rounded-xl border px-3 py-3 text-xs font-semibold transition-all text-center truncate ${
                          isMethodActive
                            ? 'border-amber-500 bg-amber-500/15 text-amber-300 shadow-md'
                            : 'border-white/10 bg-[#09090B] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                        }`}
                      >
                        {method.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Official Account Details Card */}
              <div className="rounded-2xl border border-amber-500/30 bg-[#111114] p-6 space-y-4 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-amber-400" />
                    <span className="text-sm font-bold text-zinc-100">
                      Datos de Cuenta · {activeMethodDetail.label}
                    </span>
                  </div>
                  <span className="text-xs font-mono font-bold text-amber-400">
                    {currency === 'BS' ? 'Tasa oficial BCV del día' : `Monto exacto: $${totalCalculated} USD`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {activeMethodDetail.fields.map((field) => {
                    const fieldKey = `${activeMethodDetail.id}-${field.label}`;
                    const isCopied = copiedField === fieldKey;
                    return (
                      <div
                        key={field.label}
                        className="rounded-xl border border-white/10 bg-[#09090B] p-3.5 space-y-1.5"
                      >
                        <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                          {field.label}
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs sm:text-sm text-zinc-100 font-medium break-all">
                            {field.value}
                          </span>
                          {field.copyable && (
                            <button
                              type="button"
                              onClick={() => handleCopyValue(fieldKey, field.value)}
                              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-amber-400 hover:bg-zinc-800 transition-colors shrink-0"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span className="text-emerald-400">Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copiar</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 text-xs text-zinc-300 flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Transfiere exactamente el monto indicado colocando tu nombre en el concepto. Toma captura del comprobante para subirlo en la siguiente sección.
                  </span>
                </div>
              </div>
            </div>

            {/* Right 5 cols: Order Snapshot & Continue Action */}
            <div className="lg:col-span-5 space-y-6">
              <div className="rounded-2xl border border-white/10 bg-[#111114] p-6 space-y-5">
                <h3 className="font-display text-lg font-bold text-zinc-50 border-b border-white/10 pb-3">
                  Resumen de tu Compra
                </h3>

                <dl className="space-y-3 text-xs sm:text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-400">Sector seleccionado</dt>
                    <dd className="font-semibold text-zinc-100">{activeZoneMeta.label}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-400">Capacidad total</dt>
                    <dd className="font-semibold text-zinc-100">
                      {activeZoneMeta.peopleCount * ticketQuantity === 1
                        ? '1 persona'
                        : `${activeZoneMeta.peopleCount * ticketQuantity} personas`}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-400">Cantidad de entradas</dt>
                    <dd className="font-semibold text-zinc-100">{ticketQuantity}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-400">Método elegido</dt>
                    <dd className="font-semibold text-amber-400">
                      {activeMethodDetail.label} ({currency})
                    </dd>
                  </div>
                  <div className="border-t border-white/10 pt-3 flex items-center justify-between">
                    <dt className="font-bold text-zinc-200">Total a transferir</dt>
                    <dd className="font-mono text-2xl font-bold tabular-nums text-amber-400">
                      ${totalCalculated} USD
                    </dd>
                  </div>
                </dl>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => scrollToSection('confirmar-pago')}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3.5 px-4 text-sm font-bold text-zinc-950 hover:bg-amber-400 transition-colors shadow-lg shadow-amber-500/20"
                  >
                    <span>Ya realicé el pago — Reportar Comprobante</span>
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <p className="mt-2 text-center text-[11px] text-zinc-500">
                    Paso final: adjunta tu captura y genera tu pase digital.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          SECCIÓN 4: CONFIRMACIÓN Y REPORTE DE PAGO (#confirmar-pago)
          ======================================================== */}
      <section
        id="confirmar-pago"
        ref={formSectionRef}
        className="scroll-mt-20 py-16 sm:py-24 bg-[#09090B]"
      >
        <div id="reserva" className="sr-only" aria-hidden="true" />
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          {/* Section Header */}
          <div className="text-center max-w-2xl mx-auto border-b border-white/10 pb-6 mb-10">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-widest mb-1.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-zinc-950 text-[11px] font-bold">
                3
              </span>
              <span>Paso 3 · Confirmación Final</span>
            </div>
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-zinc-50 tracking-tight">
              Reporta tu Pago & Recibe tu Entrada QR
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-zinc-400">
              Ingresa tus datos personales y adjunta tu comprobante. Nuestro equipo validará el pago y te enviará el pase digital con código QR a tu correo electrónico.
            </p>
          </div>

          {/* Form / Success Container */}
          <div className="rounded-3xl border border-white/15 bg-[#111114] p-6 sm:p-10 shadow-2xl">
            {confirmedOrder ? (
              <div className="space-y-6 text-center max-w-lg mx-auto py-4">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                  <CheckCircle2 className="h-9 w-9" />
                </div>

                <div>
                  <h3 className="font-display text-2xl sm:text-3xl font-bold text-zinc-50">
                    ¡Solicitud de Pago Recibida!
                  </h3>
                  <p className="mt-2 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                    {confirmedOrder.mensaje ||
                      `Hemos registrado tu pago por ${PAYMENT_METHOD_LABELS[confirmedOrder.payment_method]}. Al confirmarse en taquilla, recibirás tus pases digitales con código QR en tu correo.`}
                  </p>
                </div>

                <dl className="space-y-3 rounded-2xl border border-white/10 bg-[#09090B] p-5 text-left text-xs sm:text-sm">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <dt className="text-zinc-400">Número de Orden</dt>
                    <dd className="font-mono font-bold text-amber-400 text-base">
                      #{confirmedOrder.id}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-400">Titular</dt>
                    <dd className="font-semibold text-zinc-100">{confirmedOrder.buyer_name}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-400">Correo para QR</dt>
                    <dd className="font-semibold text-zinc-100 truncate max-w-[220px]">
                      {confirmedOrder.buyer_email}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-400">Sector y cupos</dt>
                    <dd className="font-semibold text-zinc-100">
                      {ZONE_PRICING[confirmedOrder.zone].label} ({confirmedOrder.people_count} {confirmedOrder.people_count === 1 ? 'persona' : 'personas'})
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-zinc-400">Monto total</dt>
                    <dd className="font-mono font-bold text-amber-400">
                      ${confirmedOrder.amount} {confirmedOrder.currency}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/10">
                    <dt className="text-zinc-400">Estado actual</dt>
                    <dd className="inline-flex items-center gap-1.5 font-bold text-amber-400 text-xs">
                      <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                      <span>Verificando pago</span>
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setConfirmedOrder(null)}
                    className="w-full rounded-xl border border-white/15 bg-zinc-900 py-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
                  >
                    Comprar otra entrada
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('inicio')}
                    className="w-full rounded-xl bg-amber-500 py-3 text-xs font-bold text-zinc-950 hover:bg-amber-400 transition-colors"
                  >
                    Volver al Inicio
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Snapshot bar of selected tickets */}
                <div className="rounded-xl border border-amber-500/25 bg-[#09090B] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="text-zinc-400">Orden para:</span>{' '}
                    <strong className="text-amber-400">{activeZoneMeta.label}</strong> ({ticketQuantity} {ticketQuantity === 1 ? 'pase' : 'pases'})
                  </div>
                  <div>
                    <span className="text-zinc-400">Canal:</span>{' '}
                    <strong className="text-zinc-200">{activeMethodDetail.shortLabel} ({currency})</strong>
                  </div>
                  <div>
                    <span className="text-zinc-400">Monto:</span>{' '}
                    <strong className="font-mono text-sm text-amber-400 font-bold">${totalCalculated} USD</strong>
                  </div>
                </div>

                {/* Personal Information Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="buyer-name"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      Nombre y Apellido del Titular
                    </label>
                    <input
                      id="buyer-name"
                      type="text"
                      required
                      maxLength={150}
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder="Ej. Valeria Mendoza"
                      className="w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-3 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-cedula"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      Cédula / Pasaporte / Documento
                    </label>
                    <input
                      id="buyer-cedula"
                      type="text"
                      required
                      maxLength={40}
                      value={buyerCedula}
                      onChange={(e) => { setBuyerCedula(e.target.value); setFieldErrors((p) => ({ ...p, cedula: '' })); }}
                      placeholder="Ej. V-24123456"
                      className={`w-full rounded-xl border ${fieldErrors.cedula ? 'border-red-500/60 bg-red-500/5' : 'border-white/15 bg-[#09090B]'} px-3.5 py-3 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500`}
                    />
                    <span className="mt-1 block text-[11px] text-zinc-500">Formato: V-12345678, E-12345678 o P-123456</span>
                    {fieldErrors.cedula && (
                      <p className="mt-1 text-[11px] font-medium text-red-400">{fieldErrors.cedula}</p>
                    )}
                  </div>

                  {/* Fecha de Nacimiento (mayoría de edad) */}
                  <div>
                    <label
                      htmlFor="buyer-birthdate"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      Fecha de Nacimiento <span className="text-amber-400 font-normal">(+18 requerido)</span>
                    </label>
                    <input
                      id="buyer-birthdate"
                      type="date"
                      required
                      max={new Date(new Date().setFullYear(new Date().getFullYear() - 18)).toISOString().split('T')[0]}
                      value={buyerBirthDate}
                      onChange={(e) => { setBuyerBirthDate(e.target.value); setFieldErrors((p) => ({ ...p, fecha_nacimiento: '' })); }}
                      className={`w-full rounded-xl border ${fieldErrors.fecha_nacimiento ? 'border-red-500/60 bg-red-500/5' : 'border-white/15 bg-[#09090B]'} px-3.5 py-3 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500`}
                    />
                    {fieldErrors.fecha_nacimiento ? (
                      <p className="mt-1 text-[11px] font-medium text-red-400">{fieldErrors.fecha_nacimiento}</p>
                    ) : (
                      <span className="mt-1 block text-[11px] text-zinc-500">El evento MOSLY es exclusivo para mayores de 18 años.</span>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-email"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      Correo Electrónico (Receptor de QR)
                    </label>
                    <input
                      id="buyer-email"
                      type="email"
                      required
                      maxLength={150}
                      value={buyerEmail}
                      onChange={(e) => { setBuyerEmail(e.target.value); setFieldErrors((p) => ({ ...p, correo: '' })); }}
                      placeholder="tu@correo.com"
                      className={`w-full rounded-xl border ${fieldErrors.correo ? 'border-red-500/60 bg-red-500/5' : 'border-white/15 bg-[#09090B]'} px-3.5 py-3 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500`}
                    />
                    {fieldErrors.correo ? (
                      <p className="mt-1 text-[11px] font-medium text-red-400">{fieldErrors.correo}</p>
                    ) : (
                      <span className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
                        <Mail className="h-3 w-3 text-amber-400" />
                        <span>Aquí enviaremos las entradas con código QR.</span>
                      </span>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-phone"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      Teléfono WhatsApp de Contacto
                    </label>
                    <input
                      id="buyer-phone"
                      type="tel"
                      required
                      maxLength={40}
                      value={buyerPhone}
                      onChange={(e) => setBuyerPhone(e.target.value)}
                      placeholder="Ej. 0412-5550199"
                      className="w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-3 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                </div>

                {/* Reference Code */}
                <div>
                  <label
                    htmlFor="payment-ref"
                    className="block text-xs font-semibold text-zinc-300 mb-1.5"
                  >
                    Número de Referencia de Pago / Transacción
                  </label>
                  <input
                    id="payment-ref"
                    type="text"
                    required
                    maxLength={100}
                    value={paymentRef}
                    onChange={(e) => { setPaymentRef(e.target.value); setFieldErrors((p) => ({ ...p, referencia: '' })); }}
                    placeholder="Ej. 00894512 o Transaction ID"
                    className={`w-full rounded-xl border ${fieldErrors.referencia ? 'border-red-500/60 bg-red-500/5' : 'border-white/15 bg-[#09090B]'} px-3.5 py-3 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500`}
                  />
                  {fieldErrors.referencia && (
                    <p className="mt-1 text-[11px] font-medium text-red-400">{fieldErrors.referencia}</p>
                  )}
                </div>

                {/* Receipt Upload Dropzone */}
                <div>
                  <span className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Comprobante de Pago ({activeMethodDetail.shortLabel} · {currency})
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      handleFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />

                  {receiptDataUrl ? (
                    <div className="rounded-xl border border-emerald-500/30 bg-[#09090B] p-4">
                      <div className="flex items-center gap-4">
                        <img
                          src={receiptDataUrl}
                          alt="Comprobante cargado"
                          className="h-24 w-24 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="truncate text-xs font-semibold text-zinc-100">
                            {receiptFilename || 'comprobante.jpg'}
                          </p>
                          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Comprobante listo para validar</span>
                          </p>
                          <div className="flex items-center gap-3 pt-2">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors"
                            >
                              Cambiar imagen
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReceiptFile(null);
                                setReceiptDataUrl(null);
                                setReceiptFilename('');
                              }}
                              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-red-400 transition-colors"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Eliminar</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => fileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragging(false);
                        handleFile(e.dataTransfer.files?.[0]);
                      }}
                      className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
                        isDragging
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-white/20 bg-[#09090B] hover:border-amber-500/40 hover:bg-[#0e0e12]'
                      }`}
                    >
                      {isProcessingImage ? (
                        <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
                      ) : (
                        <div className="rounded-full bg-white/5 p-3 mb-2">
                          <ImagePlus className="h-6 w-6 text-amber-400" />
                        </div>
                      )}
                      <span className="text-xs sm:text-sm font-semibold text-zinc-200">
                        {isProcessingImage
                          ? 'Optimizando captura...'
                          : 'Haz clic aquí o arrastra la captura de tu pago'}
                      </span>
                      <span className="mt-1 text-[11px] text-zinc-500">
                        Formatos válidos: JPG, PNG o WEBP (máximo 5 MB)
                      </span>
                    </div>
                  )}
                </div>

                {/* Error Banner — muestra errores generales Y errores por campo no capturados inline */}
                {(errorMsg || (Object.values(fieldErrors).some(Boolean) && !errorMsg)) && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-300 space-y-1"
                  >
                    {errorMsg && <p className="font-semibold">{errorMsg}</p>}
                    {Object.entries(fieldErrors)
                      .filter(([, msg]) => msg)
                      .map(([field, msg]) => (
                        <p key={field} className="text-red-400">
                          {msg}
                        </p>
                      ))}
                  </div>
                )}

                {/* Casilla de Aviso Legal Obligatoria antes de pagar */}
                <div className={`rounded-xl border ${fieldErrors.acepta_terminos_edad ? 'border-red-500/50 bg-red-500/10' : 'border-amber-500/30 bg-[#121114]'} p-4 transition-colors`}>
                  <label className="flex items-start gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={acceptedAgeTerms}
                      onChange={(e) => {
                        setAcceptedAgeTerms(e.target.checked);
                        setFieldErrors((prev) => ({ ...prev, acepta_terminos_edad: '' }));
                      }}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-[#09090B] text-amber-500 focus:ring-amber-500 focus:ring-offset-0 focus:ring-1 accent-amber-500 cursor-pointer"
                    />
                    <span className="text-xs text-zinc-300 leading-relaxed">
                      Declaro ser mayor de 18 años y acepto que debo presentar mi cédula de identidad original laminada en puerta. No se realizarán reembolsos por intento de ingreso de menores de edad.
                    </span>
                  </label>
                  {fieldErrors.acepta_terminos_edad && (
                    <p className="mt-2 text-[11px] font-medium text-red-400 pl-7">
                      {fieldErrors.acepta_terminos_edad}
                    </p>
                  )}
                </div>

                {/* Submit Action */}
                <div className="pt-2 space-y-3">
                  <button
                    type="submit"
                    disabled={isSubmitting || isProcessingImage || !acceptedAgeTerms}
                    title={!acceptedAgeTerms ? 'Debes declarar ser mayor de 18 años y aceptar la verificación en puerta para continuar.' : undefined}
                    className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 px-6 py-4 text-sm font-bold text-zinc-950 shadow-xl shadow-amber-500/25 transition-all duration-200 hover:scale-[1.01] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Enviando comprobante a verificación...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" />
                        <span>
                          Confirmar Compra (${totalCalculated} · {currency})
                        </span>
                        <ArrowRight className="h-4 w-4 ml-1" />
                      </>
                    )}
                  </button>

                  <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-500">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Transacción protegida · Pase nominal con código QR de acceso único</span>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
    </main>
  );
};

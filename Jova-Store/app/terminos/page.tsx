"use client";

import { useState } from "react";
import { SiteFooter } from "../../components/site-footer";
import { SiteHeader } from "../../components/site-header";
import {
  FREE_SHIPPING_THRESHOLD,
  SERVIENTREGA_SHIPPING_COST,
} from "../../utils/shipping";
import { createClient } from "../../utils/supabase/client";

const WHATSAPP_URL = `https://wa.me/593990343496?text=${encodeURIComponent(
  "Hola Jova Store, tengo una pregunta sobre los términos y condiciones."
)}`;
const STORE_EMAIL = "jovastore.ec@gmail.com";

const SECTIONS: { id?: string; title: string; points: string[] }[] = [
  {
    title: "Productos y precios",
    points: [
      "Vendemos Funkos originales y otros productos de colección.",
      "Los precios están en dólares y pueden cambiar. Vale el precio que aparece cuando confirmas tu pedido.",
      "La cantidad disponible se muestra en cada producto. Si algo se agota antes de confirmar tu pedido, te avisamos.",
    ],
  },
  {
    title: "Pedidos",
    points: [
      "Para comprar en la página necesitas una cuenta con tus datos reales, porque los usamos para el envío.",
      "Un pedido queda confirmado cuando verificamos el pago. Si no podemos aprobarlo, te escribimos con el motivo.",
      "También puedes hacer tu pedido por WhatsApp.",
    ],
  },
  {
    title: "Pagos",
    points: [
      "El pago es por transferencia a las cuentas que se muestran al comprar.",
      "Debes adjuntar una foto del comprobante donde se lean el valor y la fecha.",
    ],
  },
  {
    title: "Productos bajo pedido",
    points: [
      "Son productos que no tenemos en la tienda y conseguimos para ti. Se piden por WhatsApp, donde acordamos el precio, los abonos y el tiempo aproximado de llegada.",
      "El tiempo de llegada es aproximado, porque depende del proveedor y del transporte.",
    ],
  },
  {
    id: "envios",
    title: "Envíos",
    points: [
      `Enviamos a todo Ecuador por Servientrega. El envío cuesta $${SERVIENTREGA_SHIPPING_COST} y es gratis en compras desde $${FREE_SHIPPING_THRESHOLD} en la página.`,
      "El pedido demora más o menos 3 días en llegar. Es un tiempo estimado, no asegurado: puede variar según tu ciudad y Servientrega.",
      "Revisa bien tu dirección y tu teléfono antes de confirmar: el paquete se envía a los datos que escribiste.",
      "En tu cuenta puedes ver el estado de tu pedido y el rastreo del envío.",
    ],
  },
  {
    title: "Paquetes dañados en el envío",
    points: [
      "Entregamos cada producto bien embalado a Servientrega, que es responsable del paquete durante el transporte.",
      "Si la caja o la figura llega dañada por el transporte, el reclamo se hace a Servientrega.",
      "Revisa el paquete al recibirlo. Si tiene golpes o está abierto, avisa al repartidor y toma fotos en ese momento.",
      "Si necesitas el número de guía para tu reclamo, escríbenos por WhatsApp.",
    ],
  },
  {
    id: "cambios",
    title: "Cambios y devoluciones",
    points: [
      "No aceptamos cambios ni devoluciones, salvo en los casos que reconoce la Ley Orgánica de Defensa del Consumidor del Ecuador.",
      "Si recibes un producto distinto al que pediste, escríbenos por WhatsApp con tu número de pedido y fotos.",
    ],
  },
  {
    title: "Ofertas y códigos de descuento",
    points: [
      "El código de bienvenida sirve una sola vez, en la cuenta que tiene el correo suscrito.",
      "Se acepta un solo código por compra y no se suma a otras ofertas.",
    ],
  },
  {
    title: "Tus datos",
    points: [
      "Usamos tu nombre, cédula, teléfono, correo y dirección para preparar tu pedido, enviarlo y avisarte cómo va.",
      "Para la entrega, compartimos con Servientrega los datos necesarios del envío.",
      "Solo recibes correos de ofertas si te suscribes, y puedes darte de baja cuando quieras.",
      "Puedes pedirnos que corrijamos o eliminemos tus datos.",
    ],
  },
];

export default function TermsPage() {
  const [supabase] = useState(() => createClient());

  return (
    <main className="terms-page">
      <SiteHeader supabase={supabase} />
      <article className="terms">
        <h1>Términos y condiciones</h1>
        <p>
          Al comprar en Jova Store aceptas estas condiciones. Última
          actualización: 29 de diciembre de 2026.
        </p>
        {SECTIONS.map((section) => (
          <section key={section.title} id={section.id}>
            <h2>{section.title}</h2>
            <ul>
              {section.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </section>
        ))}
        <section>
          <h2>¿Tienes una pregunta?</h2>
          <p>
            Escríbenos por{" "}
            <a href={WHATSAPP_URL} target="_blank" rel="noreferrer">
              WhatsApp al 099 034 3496
            </a>{" "}
            o a <a href={`mailto:${STORE_EMAIL}`}>{STORE_EMAIL}</a>.
          </p>
        </section>
        {/* Full reloads avoid Vinext's incompatible client transition. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="terms-back" href="/">
          Volver a la tienda
        </a>
      </article>
      <SiteFooter />
    </main>
  );
}

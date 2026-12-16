-- Texto del aviso fuera de horario, editable desde APM (Flujo de conversación).
INSERT INTO "alc_flow_nodes" ("id", "content", "created_at", "updated_at")
VALUES (
    'out-of-hours',
    '💗 ¡Gracias por comunicarte con Au Pair Mexico! 💗
Nuestro horario de atención es:
🕖 Lunes a viernes: 7:00 a. m. a 10:00 p. m.
Los sábados, domingos y días festivos, la atención está sujeta a la disponibilidad de nuestros asesores.
¡Gracias por tu interés! En cuanto uno de nuestros asesores esté disponible, con gusto te atenderá.',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT ("id") DO NOTHING;

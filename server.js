const http = require('http');
const { URL } = require('url');
const fs = require('fs').promises;
const path = require('path');

const PORT = 3002;
const DB_PATH = path.join(__dirname, 'bolsa_trabajo.json');

// Base de datos inicial con ofertas fijas según el caso de estudio
const estructuraInicial = {
    ofertas: [
        { id: 1, titulo: "Desarrollador Fullstack Junior", presupuesto_maximo: 1500.00 },
        { id: 2, titulo: "Disenador UX/UI Senior", presupuesto_maximo: 3000.00 },
        { id: 3, titulo: "Analista de Datos QA", presupuesto_maximo: 2000.00 }
    ],
    postulaciones: []
};

async function inicializarBD() {
    try {
        await fs.access(DB_PATH);
    } catch {
        // Crea el archivo con ofertas por defecto si no existe
        await fs.writeFile(DB_PATH, JSON.stringify(estructuraInicial, null, 2));
    }
}

async function leerBD() {
    const data = await fs.readFile(DB_PATH, 'utf-8');
    return JSON.parse(data);
}

async function guardarBD(datos) {
    await fs.writeFile(DB_PATH, JSON.stringify(datos, null, 2));
}

const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    const reqUrl = new URL(req.url, `http://${req.headers.host}`);

    try {
        // GET /api/ofertas (Para listar los empleos en el formulario)
        if (reqUrl.pathname === '/api/ofertas' && req.method === 'GET') {
            const db = await leerBD();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(db.ofertas));
            return;
        }

        // GET /api/postulaciones (Para auditar el historial de lo que entra)
        if (reqUrl.pathname === '/api/postulaciones' && req.method === 'GET') {
            const db = await leerBD();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(db)); // Retorna todo el JSON para ver las métricas
            return;
        }

        // POST /api/postulaciones (Filtro automático del Requisito Técnico)
        if (reqUrl.pathname === '/api/postulaciones' && req.method === 'POST') {
            let body = '';
            req.on('data', chunk => { body += chunk.toString(); });
            req.on('end', async () => {
                try {
                    const { oferta_id, perfil, expectativa_salarial } = JSON.parse(body);
                    const db = await leerBD();

                    // Buscar la oferta seleccionada
                    const oferta = db.ofertas.find(o => o.id === parseInt(oferta_id));
                    if (!oferta) {
                        res.writeHead(404, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: "La oferta especificada no existe" }));
                        return;
                    }

                    const salarioPostulante = parseFloat(expectativa_salarial);
                    const presupuestoMax = oferta.presupuesto_maximo;

                    // --- LÓGICA DE FILTRO AUTOMÁTICO (REQUISITO TÉCNICO) ---
                    // Límite permitido: Presupuesto + 20%
                    const limiteTolerancia = presupuestoMax * 1.20; 
                    let estadoFinal = "Activa";

                    if (salarioPostulante > limiteTolerancia) {
                        estadoFinal = "Descartada";
                    }

                    // Insertar la postulación en el array histórico
                    const nuevaPostulacion = {
                        id: db.postulaciones.length + 1,
                        oferta_id: oferta.id,
                        oferta_titulo: oferta.titulo,
                        perfil: perfil.trim(),
                        expectativa_salarial: salarioPostulante,
                        estado: estadoFinal,
                        fecha: new Date().toISOString()
                    };

                    db.postulaciones.push(nuevaPostulacion);
                    await guardarBD(db);

                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({
                        mensaje: "Postulacion procesada",
                        resultado: estadoFinal,
                        limiteMaximoPermitido: limiteTolerancia,
                        datos: nuevaPostulacion
                    }));

                } catch (e) {
                    res.writeHead(400, { 'Content-Type': 'text/plain' });
                    res.end("Datos Invalidos");
                }
            });
            return;
        }

        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Ruta no encontrada');

    } catch (error) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Error: ' + error.message);
    }
});

inicializarBD().then(() => {
    server.listen(PORT, () => {
        console.log(`Servidor de Bolsa de Trabajo activo en http://localhost:${PORT}`);
    });
});
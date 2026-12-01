const listaSolicitudes = document.getElementById('lista-solicitudes');
const formSolicitud = document.getElementById('formSolicitud');
let solicitudes = [];
let resumenCupo = {
    activos: 0,
    maxPrestamos: 3,
    deudaActiva: 0,
    cupoDisponible: 80000000,
    cupoMaximo: 80000000
};

async function solicitarApi(metodo, datos = null, queryString = "") {
    const opciones = {
        method: metodo,
        headers: {
            'Content-Type': 'application/json'
        }
    };

    if (datos && metodo !== "GET") {
        opciones.body = JSON.stringify(datos);
    }

    const respuesta = await fetch(`../Modelo/gestionarSolicitudes.php${queryString}`, opciones);

    if (respuesta.status === 401) {
        window.location.href = 'Login.html';
        return;
    }

    const resultado = await respuesta.json();

    if (!respuesta.ok || !resultado.success) {
        throw new Error(resultado.mensaje || "Error en la solicitud");
    }

    return resultado;
}

function formatearMoneda(monto) {
    return Number(monto || 0).toLocaleString("es-CO", {
        style: "currency",
        currency: "COP",
        maximumFractionDigits: 0
    });
}

async function cargarSolicitudes() {
    try {
        const resultado = await solicitarApi("GET");
        if (!resultado) return;

        solicitudes = resultado.solicitudes || [];
        if (resultado.resumen) {
            resumenCupo = resultado.resumen;
        }

        actualizarResumenCupo();
        mostrarSolicitudes();
    } catch (error) {
        console.error("Error al cargar solicitudes:", error.message);
    }
}

function actualizarResumenCupo() {
    document.getElementById("kpiPendientes").textContent = solicitudes.filter(s => s.estado === "Pendiente").length;
    document.getElementById("kpiAprobados").textContent = solicitudes.filter(s => s.estado === "Aprobado").length;

    const elActivos = document.getElementById("kpiActivos");
    const elCupo = document.getElementById("kpiCupoDisponible");
    const infoForm = document.getElementById("infoCupoForm");
    const alertaCupo = document.getElementById("alertaCupo");
    const inputValor = document.getElementById("valorSolicitud");

    if (elActivos) {
        elActivos.textContent = `${resumenCupo.activos} / ${resumenCupo.maxPrestamos}`;
    }

    if (elCupo) {
        elCupo.textContent = formatearMoneda(resumenCupo.cupoDisponible);
        elCupo.className = resumenCupo.cupoDisponible < 100000
            ? "mb-0 fw-bold text-danger"
            : "mb-0 fw-bold text-success";
    }

    if (infoForm) {
        infoForm.textContent = `Entre $100.000 y ${formatearMoneda(resumenCupo.cupoDisponible)} (cupo disponible actual).`;
    }

    if (inputValor && resumenCupo.cupoDisponible >= 100000) {
        inputValor.max = resumenCupo.cupoDisponible;
    }

    if (alertaCupo) {
        if (resumenCupo.activos >= resumenCupo.maxPrestamos) {
            alertaCupo.textContent = `Ya tienes ${resumenCupo.activos} préstamos activos o pendientes (máximo permitido: 3). Debes terminar de pagar alguno antes de solicitar otro.`;
            alertaCupo.classList.remove("d-none");
        } else if (resumenCupo.cupoDisponible < 100000) {
            alertaCupo.textContent = `Has alcanzado el tope máximo de $80.000.000 entre préstamos activos/pendientes (en uso: ${formatearMoneda(resumenCupo.deudaActiva)}).`;
            alertaCupo.classList.remove("d-none");
        } else {
            alertaCupo.classList.add("d-none");
        }
    }
}

function mostrarSolicitudes() {
    listaSolicitudes.replaceChildren();

    const filtroEstado = document.getElementById("filtroEstadoSolicitud")?.value || "";
    const listaFiltrada = filtroEstado
        ? solicitudes.filter(s => s.estado === filtroEstado)
        : solicitudes;

    const contador = document.getElementById("contadorSolicitudes");
    if (contador) contador.textContent = `${listaFiltrada.length} solicitud(es)`;

    if (listaFiltrada.length === 0) {
        const fila = document.createElement("tr");
        const celda = document.createElement("td");
        celda.colSpan = 7;
        celda.className = "text-center py-4 text-muted";
        celda.textContent = filtroEstado
            ? `No tienes solicitudes en estado "${filtroEstado}".`
            : "Aún no has hecho ninguna solicitud.";
        fila.append(celda);
        listaSolicitudes.append(fila);
        return;
    }

    const colores = { Pendiente: "bg-warning text-dark", Aprobado: "bg-success", Rechazado: "bg-danger" };

    listaFiltrada.forEach((s) => {
        const fila = document.createElement("tr");

        const celdaCodigo = crearCelda(`#${s.idPrestamo}`);
        celdaCodigo.className = "text-center fw-semibold text-primary";

        const celdaValor = crearCelda(formatearMoneda(s.valorPrestamo));
        celdaValor.className = "text-end fw-bold";

        const celdaSaldo = document.createElement("td");
        celdaSaldo.className = "text-end";
        if (s.estado === "Aprobado") {
            const saldo = Number(s.saldoRestante ?? s.valorPrestamo);
            if (saldo <= 0) {
                const spanPaz = document.createElement("span");
                spanPaz.className = "badge bg-success-subtle text-success border border-success-subtle";
                spanPaz.textContent = "Paz y Salvo";
                celdaSaldo.append(spanPaz);
            } else {
                celdaSaldo.textContent = formatearMoneda(saldo);
                celdaSaldo.classList.add("fw-semibold", "text-danger");
            }
        } else {
            celdaSaldo.textContent = "-";
            celdaSaldo.classList.add("text-muted");
        }

        const celdaTasa = crearCelda(s.estado === "Pendiente" ? "Por definir" : `${s.tasaInteres}%`);
        celdaTasa.className = "text-center";

        const celdaCuotas = crearCelda(s.numeroCuotas);
        celdaCuotas.className = "text-center";

        const celdaEstado = document.createElement("td");
        celdaEstado.className = "text-center";
        const badge = document.createElement("span");
        badge.className = "badge " + (colores[s.estado] || "bg-secondary");
        badge.textContent = s.estado;
        celdaEstado.append(badge);

        fila.append(celdaCodigo, crearCelda(s.fechaPrestamo), celdaValor, celdaSaldo, celdaTasa, celdaCuotas, celdaEstado);
        listaSolicitudes.append(fila);
    });
}

function crearCelda(texto) {
    const celda = document.createElement("td");
    celda.textContent = texto;
    return celda;
}

if (formSolicitud) {
    formSolicitud.addEventListener("submit", async (e) => {
        e.preventDefault();

        const datos = {
            valor: Number(document.getElementById("valorSolicitud").value),
            cuotas: Number(document.getElementById("cuotasSolicitud").value)
        };

        if (resumenCupo.activos >= resumenCupo.maxPrestamos) {
            alert("Ya tienes 3 préstamos activos o pendientes. Termina de pagar alguno antes de solicitar otro.");
            return;
        }
        if (datos.valor < 100000 || datos.valor > 80000000) {
            alert("El valor debe estar entre $100.000 y $80.000.000.");
            return;
        }
        if (datos.valor > resumenCupo.cupoDisponible) {
            alert(`El monto solicitado supera tu cupo disponible actual (${formatearMoneda(resumenCupo.cupoDisponible)}). El tope acumulado es de $80.000.000.`);
            return;
        }
        if (!Number.isInteger(datos.cuotas) || datos.cuotas < 1 || datos.cuotas > 60) {
            alert("Las cuotas deben ser un entero entre 1 y 60.");
            return;
        }

        try {
            const resp = await solicitarApi("POST", datos);
            alert(resp.mensaje || "Solicitud enviada");
            formSolicitud.reset();
            document.getElementById("fechaSolicitud").value = new Date().toISOString().split("T")[0];
            await cargarSolicitudes();
        } catch (error) {
            alert(error.message);
        }
    });
}

document.getElementById("filtroEstadoSolicitud")?.addEventListener("change", mostrarSolicitudes);

document.addEventListener("wheel", () => {
    const el = document.activeElement;
    if (el && el.type === "number") el.blur();
}, { passive: true });

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("fechaSolicitud").value = new Date().toISOString().split("T")[0];
    cargarSolicitudes();
});
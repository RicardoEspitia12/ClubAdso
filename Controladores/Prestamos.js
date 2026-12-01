const listaPrestamos = document.getElementById('lista-prestamos');
const formPrestamo = document.getElementById('formPrestamo');
let prestamos = [];
let modalPrestamoInstancia = null;
let modalPagosInstancia = null;

// 1. Petición al servidor (idéntica a Actividades)
async function solicitarApi(metodo, datos = null, queryString = "") {
    const opciones = {
        method: metodo,
        headers: {
            'Content-Type': 'application/json'
        },
    };

    if (datos && metodo !== "GET") {
        opciones.body = JSON.stringify(datos);
    }

    const respuesta = await fetch(`../Modelo/gestionarPrestamos.php${queryString}`, opciones);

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

function construirQueryFiltros() {
    const codigo = document.getElementById("filtroCodigo")?.value.trim() || "";
    const documento = document.getElementById("filtroDocumento")?.value.trim() || "";
    const fechaInicio = document.getElementById("filtroFechaInicio")?.value || "";
    const fechaFin = document.getElementById("filtroFechaFin")?.value || "";
    const estado = document.getElementById("filtroEstado")?.value || "";
    const hoy = new Date().toISOString().split("T")[0];

    if (fechaInicio && fechaInicio > hoy) {
        throw new Error("La fecha inicial del filtro no puede ser futura.");
    }
    if (fechaFin && fechaFin > hoy) {
        throw new Error("La fecha final del filtro no puede ser futura.");
    }
    if (fechaInicio && fechaFin && fechaInicio > fechaFin) {
        throw new Error("La fecha inicial no puede ser mayor que la fecha final.");
    }

    const params = new URLSearchParams();
    if (codigo) params.append("codigo", codigo);
    if (documento) params.append("documento", documento);
    if (fechaInicio) params.append("fechaInicio", fechaInicio);
    if (fechaFin) params.append("fechaFin", fechaFin);
    if (estado) params.append("estado", estado);

    const qs = params.toString();
    return qs ? `?${qs}` : "";
}

// 2. Cargar lista de préstamos
async function cargarPrestamos() {
    try {
        const queryString = construirQueryFiltros();
        const resultado = await solicitarApi("GET", null, queryString);
        if (!resultado) return;

        prestamos = resultado.prestamos || [];
        mostrarResumenAdmin();
        mostrarPrestamos();
    } catch (error) {
        alert("Error al cargar los préstamos: " + error.message);
    }
}

function mostrarResumenAdmin() {
    const total = prestamos.length;
    const pendientes = prestamos.filter(p => p.estado === "Pendiente").length;
    const aprobados = prestamos.filter(p => p.estado === "Aprobado");
    const montoAprobado = aprobados.reduce((acc, p) => acc + Number(p.valorPrestamo || 0), 0);

    const elTotal = document.getElementById("kpiTotalPrestamos");
    const elPend = document.getElementById("kpiPendientesAdmin");
    const elAprob = document.getElementById("kpiAprobadosAdmin");
    const elMonto = document.getElementById("kpiMontoAprobado");

    if (elTotal) elTotal.textContent = total;
    if (elPend) elPend.textContent = pendientes;
    if (elAprob) elAprob.textContent = aprobados.length;
    if (elMonto) elMonto.textContent = formatearMoneda(montoAprobado);
}

// 3. Pintar la tabla
function mostrarPrestamos() {
    listaPrestamos.replaceChildren();

    const contador = document.getElementById("contadorPrestamos");
    if (contador) {
        contador.textContent = `${prestamos.length} préstamo(s)`;
    }

    if (prestamos.length === 0) {
        const fila = document.createElement("tr");
        const celda = document.createElement("td");
        celda.colSpan = 8;
        celda.className = "text-center py-4 text-muted";
        celda.textContent = "No se encontraron préstamos con los filtros actuales.";
        fila.append(celda);
        listaPrestamos.append(fila);
        return;
    }

    prestamos.forEach((prestamo) => {
        const fila = document.createElement("tr");

        const celdaValor = document.createElement("td");
        const divValor = document.createElement("div");
        divValor.textContent = formatearMoneda(prestamo.valorPrestamo);
        celdaValor.append(divValor);

        if (prestamo.estado === "Aprobado") {
            const saldo = Number(prestamo.saldoRestante ?? prestamo.valorPrestamo);
            const subSaldo = document.createElement("small");
            subSaldo.className = saldo <= 0 ? "text-success fw-semibold d-block" : "text-muted d-block";
            subSaldo.textContent = saldo <= 0 ? "Paz y Salvo" : `Saldo: ${formatearMoneda(saldo)}`;
            celdaValor.append(subSaldo);
        }

        const celdaEstado = document.createElement("td");
        celdaEstado.className = "text-center";
        const badgeEstado = document.createElement("span");
        const coloresEstado = { Pendiente: "bg-warning", Aprobado: "bg-success", Rechazado: "bg-danger" };
        badgeEstado.className = "badge " + (coloresEstado[prestamo.estado] || "bg-secondary");
        badgeEstado.textContent = prestamo.estado;
        celdaEstado.append(badgeEstado);

        const celdaAcciones = document.createElement("td");
        celdaAcciones.className = "text-nowrap text-center";

        if (prestamo.estado === "Pendiente") {
            const botonAprobar = document.createElement("button");
            botonAprobar.type = "button";
            botonAprobar.className = "btn btn-sm btn-success me-1";
            botonAprobar.innerHTML = '<i class="bi bi-check-lg"></i> Aprobar';
            botonAprobar.addEventListener("click", () => cambiarEstado(prestamo, "Aprobado"));

            const botonRechazar = document.createElement("button");
            botonRechazar.type = "button";
            botonRechazar.className = "btn btn-sm btn-outline-danger me-1";
            botonRechazar.innerHTML = '<i class="bi bi-x-lg"></i> Rechazar';
            botonRechazar.addEventListener("click", () => cambiarEstado(prestamo, "Rechazado"));

            celdaAcciones.append(botonAprobar, botonRechazar);
        }

        if (prestamo.estado === "Aprobado") {
            const botonPagos = document.createElement("button");
            botonPagos.type = "button";
            botonPagos.className = "btn btn-sm btn-outline-info me-1";
            botonPagos.title = "Ver cuotas pagadas";
            botonPagos.innerHTML = '<i class="bi bi-receipt"></i> Pagos';
            botonPagos.addEventListener("click", () => verPagosPrestamo(prestamo));
            celdaAcciones.append(botonPagos);
        }

        const botonEditar = document.createElement("button");
        botonEditar.type = "button";
        botonEditar.className = "btn btn-sm btn-outline-primary me-1";
        botonEditar.innerHTML = '<i class="bi bi-pencil-square"></i> Editar';
        botonEditar.addEventListener("click", () => abrirEdicion(prestamo));

        const botonEliminar = document.createElement("button");
        botonEliminar.type = "button";
        botonEliminar.className = "btn btn-sm btn-outline-danger";
        botonEliminar.innerHTML = '<i class="bi bi-trash"></i> Eliminar';
        botonEliminar.addEventListener("click", () => eliminarPrestamo(prestamo));

        celdaAcciones.append(botonEditar, botonEliminar);

        fila.append(
            crearCelda(`#${prestamo.idPrestamo}`),
            crearCelda(`${prestamo.idAsociado} - ${prestamo.nombreAsociado || ''}`),
            celdaValor,
            crearCelda(`${prestamo.tasaInteres}%`),
            crearCelda(`${prestamo.numeroCuotas} cuotas`),
            crearCelda(prestamo.fechaPrestamo),
            celdaEstado,
            celdaAcciones
        );

        listaPrestamos.append(fila);
    });
}

function crearCelda(texto) {
    const celda = document.createElement("td");
    celda.textContent = texto;
    return celda;
}

function formatearMoneda(monto) {
    return Number(monto || 0).toLocaleString("es-CO", {
        style: "currency",
        currency: "COP",
        maximumFractionDigits: 0
    });
}

// 4. Modales de Bootstrap
function obtenerModalPrestamo() {
    const modalEl = document.getElementById("modalPrestamo");
    if (!modalEl || typeof bootstrap === "undefined") return null;
    if (!modalPrestamoInstancia) {
        modalPrestamoInstancia = new bootstrap.Modal(modalEl);
    }
    return modalPrestamoInstancia;
}

function obtenerModalPagos() {
    const modalEl = document.getElementById("modalPagosPrestamo");
    if (!modalEl || typeof bootstrap === "undefined") return null;
    if (!modalPagosInstancia) {
        modalPagosInstancia = new bootstrap.Modal(modalEl);
    }
    return modalPagosInstancia;
}

// 5. Abrir para nuevo préstamo
function abrirNuevoPrestamo() {
    formPrestamo.reset();
    document.getElementById("idPrestamo").value = "";
    document.getElementById("codigo").value = "";
    const hoy = new Date().toISOString().split("T")[0];
    const inputFecha = document.getElementById("fechaPrestamo");
    if (inputFecha) {
        inputFecha.max = hoy;
        inputFecha.value = hoy;
    }
    document.getElementById("tituloModalPrestamo").textContent = "Registrar nuevo préstamo";
    obtenerModalPrestamo()?.show();
}

// 6. Abrir para editar préstamo
function abrirEdicion(prestamo) {
    formPrestamo.reset();
    document.getElementById("idPrestamo").value = prestamo.idPrestamo;
    document.getElementById("codigo").value = `#${prestamo.idPrestamo}`;
    document.getElementById("documento").value = prestamo.idAsociado;
    document.getElementById("valor").value = prestamo.valorPrestamo;

    const inputFecha = document.getElementById("fechaPrestamo");
    if (inputFecha) {
        inputFecha.max = new Date().toISOString().split("T")[0];
        inputFecha.value = prestamo.fechaPrestamo;
    }

    document.getElementById("tasa").value = prestamo.tasaInteres;
    document.getElementById("cuotas").value = prestamo.numeroCuotas;

    document.getElementById("tituloModalPrestamo").textContent = `Editar préstamo #${prestamo.idPrestamo}`;
    obtenerModalPrestamo()?.show();
}

// 7. Guardar (Crear o Editar)
formPrestamo.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const idPrestamoVal = document.getElementById("idPrestamo").value;
    const datos = {
        documento: Number(document.getElementById("documento").value),
        valor: Number(document.getElementById("valor").value),
        fechaPrestamo: document.getElementById("fechaPrestamo").value,
        tasa: Number(document.getElementById("tasa").value),
        cuotas: Number(document.getElementById("cuotas").value)
    };

    if (datos.valor > 80000000) {
        alert("El valor máximo del préstamo es de 80 millones de pesos.");
        return;
    }
    if (datos.valor < 100000) {
        alert("El valor mínimo del préstamo es de $100.000.");
        return;
    }
    if (datos.tasa < 0.5 || datos.tasa > 3) {
        alert("La tasa de interés debe estar entre 0,5 % y 3 % mensual.");
        return;
    }
    if (!Number.isInteger(datos.cuotas) || datos.cuotas < 1 || datos.cuotas > 60) {
        alert("El número de cuotas debe ser un entero entre 1 y 60.");
        return;
    }
    if (datos.fechaPrestamo > new Date().toISOString().split("T")[0]) {
        alert("La fecha del préstamo no puede ser futura.");
        return;
    }

    try {
        if (idPrestamoVal) {
            datos.codigo = Number(idPrestamoVal);
            await solicitarApi("PUT", datos);
        } else {
            await solicitarApi("POST", datos);
        }

        obtenerModalPrestamo()?.hide();
        await cargarPrestamos();
        alert(idPrestamoVal ? "Préstamo actualizado correctamente" : "Préstamo registrado correctamente");
    } catch (error) {
        alert(error.message);
    }
});

// 8. Eliminar
async function eliminarPrestamo(prestamo) {
    const confirmar = window.confirm(`¿Deseas eliminar el préstamo #${prestamo.idPrestamo} del asociado ${prestamo.idAsociado}?`);
    if (!confirmar) return;

    try {
        await solicitarApi("DELETE", { idPrestamo: prestamo.idPrestamo });
        await cargarPrestamos();
        alert("Préstamo eliminado correctamente");
    } catch (error) {
        alert(error.message);
    }
}

// 9. Aprobar o rechazar una solicitud pendiente
async function cambiarEstado(prestamo, nuevoEstado) {
    const accion = nuevoEstado === "Aprobado" ? "aprobar" : "rechazar";
    const confirmar = window.confirm(`¿Deseas ${accion} el préstamo #${prestamo.idPrestamo} del asociado ${prestamo.idAsociado}? Tasa actual: ${prestamo.tasaInteres}% (si no es la correcta, cancela y usa Editar primero).`);
    if (!confirmar) return;

    try {
        await solicitarApi("PATCH", { idPrestamo: prestamo.idPrestamo, estado: nuevoEstado });
        await cargarPrestamos();
        alert(`Préstamo ${nuevoEstado.toLowerCase()} correctamente`);
    } catch (error) {
        alert(error.message);
    }
}

// 10. Consulta 12: Ver cuotas pagadas y fechas de un préstamo por código
async function verPagosPrestamo(prestamo) {
    const modal = obtenerModalPagos();
    const titulo = document.getElementById("tituloModalPagos");
    const lista = document.getElementById("lista-pagos-modal");

    if (titulo) titulo.textContent = `Cuotas Pagadas - Préstamo #${prestamo.idPrestamo}`;
    document.getElementById("pagoAsociadoInfo").textContent = `${prestamo.idAsociado} - ${prestamo.nombreAsociado || ''}`;
    document.getElementById("pagoValorTotal").textContent = formatearMoneda(prestamo.valorPrestamo);
    document.getElementById("pagoTotalAbonado").textContent = "$0";
    document.getElementById("pagoSaldoRestante").textContent = formatearMoneda(prestamo.valorPrestamo);

    lista.innerHTML = '<tr><td colspan="3" class="text-center py-3 text-muted">Cargando cuotas...</td></tr>';
    modal?.show();

    try {
        const res = await solicitarApi("GET", null, `?accion=pagos&idPrestamo=${prestamo.idPrestamo}`);
        const detalle = res.prestamo;
        const pagos = res.pagos || [];

        document.getElementById("pagoTotalAbonado").textContent = formatearMoneda(detalle.totalPagado);
        document.getElementById("pagoSaldoRestante").textContent = formatearMoneda(detalle.saldoRestante);

        lista.replaceChildren();
        if (pagos.length === 0) {
            lista.innerHTML = '<tr><td colspan="3" class="text-center py-3 text-muted">Este préstamo aún no registra cuotas pagadas.</td></tr>';
            return;
        }

        pagos.forEach((pago, idx) => {
            const fila = document.createElement("tr");
            const celdaValor = crearCelda(formatearMoneda(pago.valorCuota));
            celdaValor.className = "text-end fw-semibold text-success";
            fila.append(
                crearCelda(`Cuota #${idx + 1} (ID ${pago.idPago})`),
                crearCelda(pago.fechaPago),
                celdaValor
            );
            lista.append(fila);
        });
    } catch (error) {
        lista.innerHTML = `<tr><td colspan="3" class="text-center py-3 text-danger">${error.message}</td></tr>`;
    }
}

document.getElementById("formFiltrosPrestamos")?.addEventListener("submit", (e) => {
    e.preventDefault();
    cargarPrestamos();
});

document.getElementById("btnLimpiarFiltrosPrestamo")?.addEventListener("click", () => {
    document.getElementById("formFiltrosPrestamos")?.reset();
    cargarPrestamos();
});

document.getElementById("btnNuevoPrestamo")?.addEventListener("click", abrirNuevoPrestamo);

document.addEventListener("DOMContentLoaded", () => {
    const hoy = new Date().toISOString().split("T")[0];
    const fInicio = document.getElementById("filtroFechaInicio");
    const fFin = document.getElementById("filtroFechaFin");
    if (fInicio) fInicio.max = hoy;
    if (fFin) fFin.max = hoy;
    cargarPrestamos();
});
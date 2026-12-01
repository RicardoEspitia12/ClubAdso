const listaActividades = document.getElementById('lista-actividades');
let esAdministrador = false;
let actividades = [];
let modalActividadInstancia = null;
let modalParticipantesInstancia = null;

function obtenerModalActividad() {
    const modalEl = document.getElementById("modalActividad");
    if (!modalEl || typeof bootstrap === "undefined") return null;
    if (!modalActividadInstancia) {
        modalActividadInstancia = new bootstrap.Modal(modalEl);
    }
    return modalActividadInstancia;
}

function obtenerModalParticipantes() {
    const modalEl = document.getElementById("modalParticipantes");
    if (!modalEl || typeof bootstrap === "undefined") return null;
    if (!modalParticipantesInstancia) {
        modalParticipantesInstancia = new bootstrap.Modal(modalEl);
    }
    return modalParticipantesInstancia;
}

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

    const respuesta = await fetch(`../Modelo/gestionarActividades.php${queryString}`, opciones);

    if (respuesta.status === 401) {
        window.location.href = 'Login.html';
        return;
    }

    const resultado = await respuesta.json();

    if (!respuesta.ok || !resultado.succes) {
        throw new Error(resultado.message || resultado.mensaje || "Error en la solicitud");
    }

    return resultado;
}

function construirQueryFiltros() {
    const nombre = document.getElementById("filtroNombre")?.value.trim() || "";
    const municipio = document.getElementById("filtroMunicipio")?.value || "";
    const anio = document.getElementById("filtroAnio")?.value.trim() || "";

    const params = new URLSearchParams();
    if (nombre) params.append("nombre", nombre);
    if (municipio) params.append("municipio", municipio);
    if (anio) params.append("anio", anio);

    const qs = params.toString();
    return qs ? `?${qs}` : "";
}

async function cargarActividades() {
    try {
        const queryString = construirQueryFiltros();
        const resultado = await solicitarApi("GET", null, queryString);
        if (!resultado) return;

        esAdministrador = (resultado.rol === "admin");
        actividades = resultado.actividades || [];

        configurarInterfaz();
        mostrarResumen();
        mostrarActividades();

    } catch (error) {
        alert("Error al cargar las actividades: " + error.message);
    }
}

function configurarInterfaz() {
    const botonNueva = document.getElementById("nuevaActividad");
    const encabezadoAcciones = document.getElementById("encabezadoAcciones");
    const inputFecha = document.getElementById("fechaEvento");

    const resumenAdmin = document.getElementById("resumenAdmin");
    const resumenAsociado = document.getElementById("resumenAsociado");
    const thTotalRecaudado = document.getElementById("thTotalRecaudado");
    const thFondoClub = document.getElementById("thFondoClub");
    const thRepartoAsociados = document.getElementById("thRepartoAsociados");

    if (inputFecha) {
        const hoy = new Date().toISOString().split('T')[0];
        inputFecha.min = hoy;
    }

    if (esAdministrador) {
        if (botonNueva) {
            botonNueva.classList.remove("d-none");
            botonNueva.onclick = abrirNuevaActividad;
        }
        if (encabezadoAcciones) encabezadoAcciones.textContent = "Acciones";

        resumenAdmin?.classList.remove("d-none");
        resumenAsociado?.classList.add("d-none");

        thTotalRecaudado?.classList.remove("d-none");
        thFondoClub?.classList.remove("d-none");
        thRepartoAsociados?.classList.remove("d-none");
    } else {
        if (botonNueva) {
            botonNueva.classList.add("d-none");
        }
        if (encabezadoAcciones) encabezadoAcciones.textContent = "Participación";

        resumenAdmin?.classList.add("d-none");
        resumenAsociado?.classList.remove("d-none");

        thTotalRecaudado?.classList.add("d-none");
        thFondoClub?.classList.add("d-none");
        thRepartoAsociados?.classList.add("d-none");
    }
}

function mostrarResumen() {
    if (esAdministrador) {
        const totalActividades = actividades.length;
        let totalRecaudado = 0;

        actividades.forEach(act => {
            totalRecaudado += Number(act.totalRecaudado || 0);
        });

        const fondoClub = totalRecaudado * 0.50;
        const fondoAsociados = totalRecaudado * 0.50;

        const elTotal = document.getElementById("resumenTotalActividades");
        const elRecaudo = document.getElementById("resumenTotalRecaudado");
        const elClub = document.getElementById("resumenFondoClub");
        const elAsoc = document.getElementById("resumenFondoAsociados");

        if (elTotal) elTotal.textContent = totalActividades;
        if (elRecaudo) elRecaudo.textContent = formatearMoneda(totalRecaudado);
        if (elClub) elClub.textContent = formatearMoneda(fondoClub);
        if (elAsoc) elAsoc.textContent = formatearMoneda(fondoAsociados);
    } else {
        let disponibles = 0;
        let misParticipaciones = 0;
        let misGanancias = 0;

        actividades.forEach(act => {
            if (!act.esPasada) {
                disponibles++;
            }
            if (act.inscrito) {
                misParticipaciones++;
                misGanancias += Number(act.gananciaPorAsociado || 0);
            }
        });

        const elDisp = document.getElementById("asociadoDisponibles");
        const elPart = document.getElementById("asociadoParticipaciones");
        const elGan = document.getElementById("asociadoGanancias");

        if (elDisp) elDisp.textContent = disponibles;
        if (elPart) elPart.textContent = misParticipaciones;
        if (elGan) elGan.textContent = formatearMoneda(misGanancias);
    }
}

function mostrarActividades() {
    listaActividades.replaceChildren();

    const contador = document.getElementById("contadorActividades");
    if (contador) {
        contador.textContent = `${actividades.length} actividad(es)`;
    }

    if (actividades.length === 0) {
        const fila = document.createElement("tr");
        const celda = document.createElement("td");
        celda.colSpan = esAdministrador ? 7 : 4;
        celda.className = "text-center py-4 text-muted";
        celda.textContent = "No hay actividades que coincidan con la búsqueda.";
        fila.append(celda);
        listaActividades.append(fila);
        return;
    }

    actividades.forEach((actividad) => {
        const fila = document.createElement("tr");

        // 1. Actividad + Hora en formato AM / PM
        const celdaNombre = document.createElement("td");
        const divNombre = document.createElement("div");
        divNombre.className = "fw-bold text-dark";
        divNombre.textContent = actividad.nombreActividad;

        const smallHora = document.createElement("small");
        smallHora.className = "text-muted";
        smallHora.innerHTML = `<i class="bi bi-clock me-1"></i>${formatearHoraAMPM(actividad.horaInicio)}`;
        celdaNombre.append(divNombre, smallHora);

        // 2. Fecha + Estado
        const celdaFecha = document.createElement("td");
        const spanFecha = document.createElement("span");
        spanFecha.textContent = actividad.fechaEvento;

        const badgeEstado = document.createElement("span");
        if (actividad.esPasada) {
            badgeEstado.className = "badge bg-secondary ms-1";
            badgeEstado.textContent = "Finalizada";
        } else {
            badgeEstado.className = "badge bg-success-subtle text-success border border-success-subtle ms-1";
            badgeEstado.textContent = "Próxima";
        }
        celdaFecha.append(spanFecha, badgeEstado);

        // 3. Municipio
        const celdaMunicipio = document.createElement("td");
        const badgeMun = document.createElement("span");
        badgeMun.className = "badge badge-municipio px-2 py-1";
        badgeMun.textContent = actividad.municipio;
        celdaMunicipio.append(badgeMun);

        fila.append(celdaNombre, celdaFecha, celdaMunicipio);

        if (esAdministrador) {
            // 4. Total Recaudado (Solo Admin)
            const celdaRecaudo = document.createElement("td");
            celdaRecaudo.className = "fw-semibold text-dark";
            celdaRecaudo.textContent = formatearMoneda(actividad.totalRecaudado);

            // 5. Fondo Club 50% (Solo Admin)
            const celdaFondoClub = document.createElement("td");
            celdaFondoClub.className = "text-primary fw-semibold";
            celdaFondoClub.textContent = formatearMoneda(actividad.fondoClub);

            // 6. Reparto Asociados 50% (Solo Admin)
            const celdaReparto = document.createElement("td");
            if (actividad.totalParticipantes > 0) {
                celdaReparto.innerHTML = `
                    <div><span class="badge bg-primary-subtle text-primary border border-primary-subtle">${actividad.totalParticipantes} participante(s)</span></div>
                    <small class="text-success fw-bold">${formatearMoneda(actividad.gananciaPorAsociado)} c/u</small>
                `;
            } else {
                celdaReparto.innerHTML = `
                    <span class="text-muted small">0 participantes</span><br>
                    <small class="text-muted">Pendiente</small>
                `;
            }

            // 7. Acciones Admin
            const celdaAcciones = document.createElement("td");
            celdaAcciones.className = "text-center text-nowrap";

            const btnVer = document.createElement("button");
            btnVer.type = "button";
            btnVer.className = "btn btn-sm btn-outline-info me-1";
            btnVer.title = "Ver Asociados Participantes";
            btnVer.innerHTML = '<i class="bi bi-people"></i>';
            btnVer.addEventListener("click", () => verParticipantes(actividad));

            const btnEditar = document.createElement("button");
            btnEditar.type = "button";
            btnEditar.className = "btn btn-sm btn-outline-primary me-1";
            btnEditar.title = "Editar actividad";
            btnEditar.innerHTML = '<i class="bi bi-pencil-square"></i>';
            btnEditar.addEventListener("click", () => abrirEdicion(actividad));

            const btnEliminar = document.createElement("button");
            btnEliminar.type = "button";
            btnEliminar.className = "btn btn-sm btn-outline-danger";
            btnEliminar.title = "Eliminar actividad";
            btnEliminar.innerHTML = '<i class="bi bi-trash"></i>';
            btnEliminar.addEventListener("click", () => eliminarActividad(actividad));

            celdaAcciones.append(btnVer, btnEditar, btnEliminar);
            fila.append(celdaRecaudo, celdaFondoClub, celdaReparto, celdaAcciones);
        } else {
            // 4. Participación del Asociado (Sin ver totales internos del club)
            const celdaParticipacion = document.createElement("td");
            celdaParticipacion.className = "text-center text-nowrap";

            if (actividad.esPasada) {
                if (actividad.inscrito) {
                    const ganancia = Number(actividad.gananciaPorAsociado || 0);
                    celdaParticipacion.innerHTML = `
                        <span class="badge bg-success mb-1"><i class="bi bi-check-circle me-1"></i>Participaste</span><br>
                        <small class="text-success fw-bold">${ganancia > 0 ? `Tu ganancia: ${formatearMoneda(ganancia)}` : 'Reparto pendiente'}</small>
                    `;
                } else {
                    celdaParticipacion.innerHTML = `<span class="badge bg-secondary">No participaste</span>`;
                }
            } else {
                if (actividad.inscrito) {
                    const contInscrito = document.createElement("div");
                    contInscrito.className = "d-flex flex-column align-items-center gap-1";

                    const badgeInscrito = document.createElement("span");
                    badgeInscrito.className = "badge bg-success";
                    badgeInscrito.innerHTML = '<i class="bi bi-check-circle me-1"></i>Inscrito';

                    const btnCancelar = document.createElement("button");
                    btnCancelar.type = "button";
                    btnCancelar.className = "btn btn-sm btn-outline-danger py-0 px-2 small";
                    btnCancelar.textContent = "Cancelar";
                    btnCancelar.addEventListener("click", () => cancelarInscripcion(actividad.idActividad));

                    contInscrito.append(badgeInscrito, btnCancelar);

                    if (Number(actividad.gananciaPorAsociado || 0) > 0) {
                        const infoGan = document.createElement("small");
                        infoGan.className = "text-success fw-bold";
                        infoGan.textContent = `Tu parte: ${formatearMoneda(actividad.gananciaPorAsociado)}`;
                        contInscrito.append(infoGan);
                    }

                    celdaParticipacion.append(contInscrito);
                } else {
                    const btnInscribirme = document.createElement("button");
                    btnInscribirme.type = "button";
                    btnInscribirme.className = "btn btn-sm btn-primary px-3 fw-semibold";
                    btnInscribirme.innerHTML = '<i class="bi bi-person-plus me-1"></i>Participar';
                    btnInscribirme.addEventListener("click", () => inscribirme(actividad.idActividad));
                    celdaParticipacion.append(btnInscribirme);
                }
            }

            fila.append(celdaParticipacion);
        }

        listaActividades.append(fila);
    });
}

async function inscribirme(idActividad) {
    try {
        const res = await solicitarApi("POST", {
            accion: "inscribirse",
            idActividad: idActividad
        });
        alert(res.message);
        await cargarActividades();
    } catch (error) {
        alert(error.message);
    }
}

async function cancelarInscripcion(idActividad) {
    if (!confirm("¿Deseas cancelar tu participación en esta actividad?")) {
        return;
    }
    try {
        const res = await solicitarApi("POST", {
            accion: "cancelarInscripcion",
            idActividad: idActividad
        });
        alert(res.message);
        await cargarActividades();
    } catch (error) {
        alert(error.message);
    }
}

async function verParticipantes(actividad) {
    const modalEl = obtenerModalParticipantes();
    const titulo = document.getElementById("tituloModalParticipantes");
    const infoRecaudo = document.getElementById("infoRecaudoActividad");
    const infoGanancia = document.getElementById("infoGananciaIndividual");
    const lista = document.getElementById("lista-participantes-modal");

    titulo.textContent = `Participantes - ${actividad.nombreActividad}`;
    infoRecaudo.innerHTML = `<strong>Total Recaudado:</strong> ${formatearMoneda(actividad.totalRecaudado)} (50% Club: ${formatearMoneda(actividad.fondoClub)})`;
    infoGanancia.innerHTML = `<strong>50% Reparto c/u:</strong> ${formatearMoneda(actividad.gananciaPorAsociado)}`;

    lista.innerHTML = '<tr><td colspan="5" class="text-center py-3 text-muted">Cargando participantes...</td></tr>';
    modalEl?.show();

    try {
        const res = await solicitarApi("GET", null, `?accion=participantes&idActividad=${actividad.idActividad}`);
        const participantes = res.participantes || [];

        lista.replaceChildren();

        if (participantes.length === 0) {
            const fila = document.createElement("tr");
            fila.innerHTML = '<td colspan="5" class="text-center py-3 text-muted">Aún no hay asociados inscritos en esta actividad.</td>';
            lista.append(fila);
            return;
        }

        participantes.forEach(asoc => {
            const fila = document.createElement("tr");
            fila.append(
                crearCeldaNegrita(asoc.documento),
                crearCelda(`${asoc.nombre} ${asoc.apellidos}`),
                crearCelda(asoc.telefono || 'N/A'),
                crearCelda(asoc.email || 'N/A'),
                crearCelda(asoc.ciudad || 'N/A')
            );
            lista.append(fila);
        });

    } catch (error) {
        lista.innerHTML = `<tr><td colspan="5" class="text-center py-3 text-danger">Error: ${error.message}</td></tr>`;
    }
}

function crearCelda(texto) {
    const celda = document.createElement("td");
    celda.textContent = texto;
    return celda;
}

function crearCeldaNegrita(texto) {
    const celda = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = texto;
    celda.append(strong);
    return celda;
}

function abrirNuevaActividad() {
    const form = document.getElementById("formActividad");
    form.reset();
    document.getElementById("idActividad").value = "";
    document.getElementById("horaInicio").value = "08:00";
    document.getElementById("tituloModalActividad").textContent = "Nueva actividad";

    const inputFecha = document.getElementById("fechaEvento");
    if (inputFecha) {
        inputFecha.min = new Date().toISOString().split('T')[0];
    }

    obtenerModalActividad()?.show();
}

function abrirEdicion(actividad) {
    const form = document.getElementById("formActividad");
    form.reset();
    document.getElementById("idActividad").value = actividad.idActividad;
    document.getElementById("nombreActividad").value = actividad.nombreActividad;
    document.getElementById("fechaEvento").value = actividad.fechaEvento;
    document.getElementById("horaInicio").value = actividad.horaInicio ? actividad.horaInicio.substring(0, 5) : "08:00";
    document.getElementById("municipio").value = actividad.municipio;
    document.getElementById("totalRecaudado").value = actividad.totalRecaudado ?? 0;
    document.getElementById("tituloModalActividad").textContent = "Editar actividad";

    obtenerModalActividad()?.show();
}

async function guardarActividad(event) {
    event.preventDefault();

    const idVal = document.getElementById("idActividad").value;
    const datos = {
        nombreActividad: document.getElementById("nombreActividad").value.trim(),
        fechaEvento: document.getElementById("fechaEvento").value,
        horaInicio: document.getElementById("horaInicio").value,
        municipio: document.getElementById("municipio").value,
        totalRecaudado: document.getElementById("totalRecaudado").value === "" ? 0 : Number(document.getElementById("totalRecaudado").value)
    };

    const hoy = new Date().toISOString().split('T')[0];
    if (!idVal && datos.fechaEvento < hoy) {
        alert("No se pueden registrar actividades en fechas pasadas.");
        return;
    }

    try {
        if (idVal) {
            datos.idActividad = Number(idVal);
            await solicitarApi("PUT", datos);
        } else {
            await solicitarApi("POST", datos);
        }
        obtenerModalActividad()?.hide();
        await cargarActividades();
        alert(idVal ? "Actividad actualizada correctamente" : "Actividad creada correctamente");
    } catch (error) {
        alert(error.message);
    }
}

async function eliminarActividad(actividad) {
    const confirmar = confirm(`¿Estás seguro de eliminar la actividad "${actividad.nombreActividad}"?\nSe cancelarán también todas las inscripciones asociadas.`);
    if (!confirmar) return;

    try {
        await solicitarApi("DELETE", { idActividad: actividad.idActividad });
        await cargarActividades();
        alert("Actividad eliminada correctamente");
    } catch (error) {
        alert(error.message);
    }
}

function formatearMoneda(monto) {
    return Number(monto || 0).toLocaleString("es-CO", {
        style: "currency",
        currency: "COP",
        maximumFractionDigits: 0
    });
}

function formatearHoraAMPM(horaStr) {
    if (!horaStr) return "08:00 a. m.";
    const partes = horaStr.split(":");
    let horas = parseInt(partes[0], 10);
    const minutos = (partes[1] || "00").padStart(2, "0");
    if (isNaN(horas)) return horaStr;

    const periodo = horas >= 12 ? "p. m." : "a. m.";
    horas = horas % 12;
    if (horas === 0) horas = 12;

    return `${String(horas).padStart(2, "0")}:${minutos} ${periodo}`;
}

const formActividad = document.getElementById("formActividad");
if (formActividad) {
    formActividad.addEventListener("submit", guardarActividad);
}

const formFiltrosActividad = document.getElementById("formFiltrosActividad");
if (formFiltrosActividad) {
    formFiltrosActividad.addEventListener("submit", (e) => {
        e.preventDefault();
        cargarActividades();
    });
}

const btnLimpiarFiltros = document.getElementById("btnLimpiarFiltros");
if (btnLimpiarFiltros) {
    btnLimpiarFiltros.addEventListener("click", () => {
        formFiltrosActividad?.reset();
        cargarActividades();
    });
}

cargarActividades();
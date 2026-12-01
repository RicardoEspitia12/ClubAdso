<?php
session_start();

header("Content-Type: application/json; charset=UTF-8");

function leerDatos()
{
    $contenido = file_get_contents("php://input");
    if (empty($contenido)) {
        return [];
    }
    $datos = json_decode($contenido, true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        http_response_code(400);
        throw new Exception("Error al decodificar JSON: " . json_last_error_msg());
    }
    return $datos;
}

function validarId($id)
{
    $idActividad = filter_var($id, FILTER_VALIDATE_INT, ["options" => ["min_range" => 1]]);
    if ($idActividad === false) {
        http_response_code(400);
        throw new Exception("El identificador de la actividad no es válido");
    }
    return $idActividad;
}

try {
    if (!isset($_SESSION["documento"], $_SESSION["rol"])) {
        http_response_code(401);
        throw new Exception("Inicia sesión para consultar las actividades");
    }

    $metodo = $_SERVER["REQUEST_METHOD"];
    $rol = $_SESSION["rol"];
    $documento = $_SESSION["documento"];

    if (!in_array($metodo, ["GET", "POST", "PUT", "DELETE"], true)) {
        http_response_code(405);
        throw new Exception("Método HTTP no permitido");
    }

    require_once __DIR__ . "/Actividad.php";
    $actividad = new Actividad();

    $resultado = [];

    switch ($metodo) {
        case "GET":
            // Consulta 14: Obtener lista de asociados participantes de una actividad (Solo Admin)
            if (isset($_GET['accion']) && $_GET['accion'] === 'participantes' && isset($_GET['idActividad'])) {
                if ($rol !== "admin") {
                    http_response_code(403);
                    throw new Exception("No tienes permiso para ver el listado de participantes.");
                }
                $idAct = validarId($_GET['idActividad']);
                $participantes = $actividad->obtenerParticipantes($idAct);
                $resultado = [
                    "succes" => true,
                    "participantes" => $participantes
                ];
                http_response_code(200);
                break;
            }

            // Filtros opcionales (Consultas 9, 10, 13, 14)
            $filtros = [
                'nombre'    => $_GET['nombre'] ?? '',
                'municipio' => $_GET['municipio'] ?? '',
                'anio'      => $_GET['anio'] ?? ''
            ];

            $listaActividades = $actividad->obtenerActividades($documento, $filtros);

            // Si no es admin, ocultar totales financieros internos del club
            if ($rol !== "admin") {
                foreach ($listaActividades as &$act) {
                    $miGanancia = (!empty($act['inscrito'])) ? $act['gananciaPorAsociado'] : 0;
                    unset($act['totalRecaudado'], $act['fondoClub'], $act['fondoAsociados'], $act['totalParticipantes']);
                    $act['gananciaPorAsociado'] = $miGanancia;
                }
                unset($act);
            }

            $resultado = [
                "succes" => true,
                "rol" => $rol,
                "documento" => $documento,
                "actividades" => $listaActividades
            ];
            http_response_code(200);
            break;

        case "POST":
            $datos = leerDatos();
            $accion = $datos['accion'] ?? '';

            if ($accion === 'inscribirse') {
                $idActividad = validarId($datos['idActividad'] ?? null);
                $actividad->inscribirAsociado($idActividad, $documento);
                $resultado = [
                    "succes" => true,
                    "message" => "¡Te has inscrito exitosamente a la actividad!"
                ];
                http_response_code(200);
                break;
            }

            if ($accion === 'cancelarInscripcion') {
                $idActividad = validarId($datos['idActividad'] ?? null);
                $actividad->cancelarInscripcion($idActividad, $documento);
                $resultado = [
                    "succes" => true,
                    "message" => "Has cancelado tu inscripción a la actividad"
                ];
                http_response_code(200);
                break;
            }

            if ($rol !== "admin") {
                http_response_code(403);
                throw new Exception("Solo los administradores pueden crear nuevas actividades.");
            }

            $actividad->guardar($datos);
            $resultado = [
                "succes" => true,
                "message" => "Actividad creada exitosamente"
            ];
            http_response_code(201);
            break;

        case "PUT":
            if ($rol !== "admin") {
                http_response_code(403);
                throw new Exception("Solo los administradores pueden editar actividades.");
            }

            $datos = leerDatos();
            $datos["idActividad"] = validarId($datos["idActividad"] ?? null);

            if (!$actividad->editar($datos)) {
                http_response_code(404);
                throw new Exception("No se encontró la actividad para actualizar");
            }

            $resultado = [
                "succes" => true,
                "message" => "Actividad actualizada correctamente"
            ];
            http_response_code(200);
            break;

        case "DELETE":
            if ($rol !== "admin") {
                http_response_code(403);
                throw new Exception("Solo los administradores pueden eliminar actividades.");
            }

            $datos = leerDatos();
            $idActividad = validarId($datos["idActividad"] ?? null);

            if (!$actividad->eliminar($idActividad)) {
                http_response_code(404);
                throw new Exception("No se encontró la actividad para eliminar");
            }

            $resultado = [
                "succes" => true,
                "message" => "Actividad eliminada correctamente"
            ];
            http_response_code(200);
            break;
    }

    echo json_encode($resultado);

} catch (Exception $e) {
    if (http_response_code() < 400) {
        http_response_code(400);
    }
    echo json_encode([
        "succes" => false,
        "message" => $e->getMessage()
    ]);
}
?>
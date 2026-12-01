<?php
session_start();
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/Prestamo.php';

if (!isset($_SESSION['documento'], $_SESSION['rol'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'mensaje' => 'Inicia sesión para gestionar los préstamos.']);
    exit;
}

if ($_SESSION['rol'] !== 'admin') {
    http_response_code(403);
    echo json_encode(['success' => false, 'mensaje' => 'No tienes permiso para acceder a este módulo.']);
    exit;
}

$metodo = $_SERVER['REQUEST_METHOD'];
$prestamoObj = new Prestamo();

try {
    switch ($metodo) {
        // GET: Listar préstamos (con filtros) o consultar cuotas de un préstamo (Consulta 12)
        case 'GET':
            if (isset($_GET['accion']) && $_GET['accion'] === 'pagos' && isset($_GET['idPrestamo'])) {
                $idPrestamo = filter_var($_GET['idPrestamo'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
                if ($idPrestamo === false) {
                    throw new Exception("Código de préstamo no válido.");
                }
                $detalle = $prestamoObj->obtenerPagosPorPrestamo($idPrestamo);
                echo json_encode([
                    'success'  => true,
                    'prestamo' => $detalle['prestamo'],
                    'pagos'    => $detalle['pagos']
                ]);
                break;
            }

            $filtros = [
                'codigo'      => $_GET['codigo'] ?? '',
                'documento'   => $_GET['documento'] ?? '',
                'fechaInicio' => $_GET['fechaInicio'] ?? '',
                'fechaFin'    => $_GET['fechaFin'] ?? '',
                'estado'      => $_GET['estado'] ?? ''
            ];

            $lista = $prestamoObj->obtenerPrestamos($filtros);
            echo json_encode([
                'success' => true,
                'prestamos' => $lista
            ]);
            break;

        // POST: Registrar préstamo
        case 'POST':
            $datos = json_decode(file_get_contents('php://input'), true);
            if (!is_array($datos)) {
                throw new Exception("Datos JSON inválidos.");
            }

            $resultado = $prestamoObj->guardar($datos);
            echo json_encode([
                'success' => $resultado,
                'mensaje' => $resultado ? 'Préstamo registrado con éxito' : 'No se pudo registrar el préstamo'
            ]);
            break;

        // PUT: Actualizar préstamo
        case 'PUT':
            $datos = json_decode(file_get_contents('php://input'), true);
            if (!is_array($datos)) {
                throw new Exception("Datos JSON inválidos.");
            }

            $resultado = $prestamoObj->editar($datos);
            echo json_encode([
                'success' => $resultado,
                'mensaje' => $resultado ? 'Préstamo actualizado con éxito' : 'No se pudo actualizar el préstamo'
            ]);
            break;

        // PATCH: Aprobar o rechazar una solicitud pendiente
        case 'PATCH':
            $datos = json_decode(file_get_contents('php://input'), true);
            if (!is_array($datos)) {
                throw new Exception("Datos JSON inválidos.");
            }

            $resultado = $prestamoObj->cambiarEstado($datos['idPrestamo'] ?? 0, $datos['estado'] ?? '');
            echo json_encode([
                'success' => $resultado,
                'mensaje' => $resultado ? 'Estado del préstamo actualizado' : 'No se pudo actualizar el estado'
            ]);
            break;

        // DELETE: Eliminar préstamo
        case 'DELETE':
            $datos = json_decode(file_get_contents('php://input'), true);
            if (!is_array($datos)) {
                throw new Exception("Datos JSON inválidos.");
            }

            $resultado = $prestamoObj->eliminar($datos['idPrestamo'] ?? 0);
            echo json_encode([
                'success' => $resultado,
                'mensaje' => $resultado ? 'Préstamo eliminado con éxito' : 'No se pudo eliminar el préstamo'
            ]);
            break;

        default:
            http_response_code(405);
            echo json_encode(['success' => false, 'mensaje' => 'Método no soportado']);
            break;
    }
} catch (PDOException $e) {
    if ($e->getCode() == 23000) {
        echo json_encode(['success' => false, 'mensaje' => 'No se pudo completar la operación por restricción de datos relacionados.']);
    } else {
        echo json_encode(['success' => false, 'mensaje' => 'Error de base de datos: ' . $e->getMessage()]);
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'mensaje' => $e->getMessage()]);
}
?>
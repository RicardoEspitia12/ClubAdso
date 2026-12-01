<?php
require_once __DIR__ . '/../Config/conexion.php';

class Prestamo
{
    private $conexion;
    private const CUPO_MAXIMO = 80000000;
    private const MAX_PRESTAMOS_ACTIVOS = 3;

    public function __construct()
    {
        $conexionDB = new Conexion();
        $this->conexion = $conexionDB->conectar();
    }

    // 1. Obtener la lista de préstamos con filtros opcionales (Consultas 3, 4, 5, 7 y 12)
    public function obtenerPrestamos($filtros = [])
    {
        $hoy = date('Y-m-d');
        $fechaMinima = '2000-01-01';

        if (!empty($filtros['fechaInicio'])) {
            if ($filtros['fechaInicio'] > $hoy) {
                throw new Exception("La fecha inicial del filtro no puede ser futura.");
            }
            if ($filtros['fechaInicio'] < $fechaMinima) {
                throw new Exception("La fecha inicial del filtro no puede ser anterior al año 2000.");
            }
        }

        if (!empty($filtros['fechaFin'])) {
            if ($filtros['fechaFin'] > $hoy) {
                throw new Exception("La fecha final del filtro no puede ser futura.");
            }
            if ($filtros['fechaFin'] < $fechaMinima) {
                throw new Exception("La fecha final del filtro no puede ser anterior al año 2000.");
            }
        }

        if (!empty($filtros['fechaInicio']) && !empty($filtros['fechaFin'])) {
            if ($filtros['fechaInicio'] > $filtros['fechaFin']) {
                throw new Exception("La fecha inicial no puede ser mayor que la fecha final.");
            }
        }

        $sql = "SELECT p.idPrestamo,
                       p.valorPrestamo,
                       p.tasaInteres,
                       p.numeroCuotas,
                       p.fechaPrestamo,
                       p.estado,
                       a.documento AS idAsociado,
                       CONCAT(a.nombre, ' ', a.apellidos) AS nombreAsociado,
                       COALESCE(SUM(pc.valorCuota), 0) AS totalPagado,
                       GREATEST(p.valorPrestamo - COALESCE(SUM(pc.valorCuota), 0), 0) AS saldoRestante
                FROM prestamos p
                INNER JOIN asociados a ON p.idAsociado = a.idAsociado
                LEFT JOIN pagos_cuotas pc ON p.idPrestamo = pc.idPrestamo
                WHERE 1=1";

        $parametros = [];

        if (!empty($filtros['codigo'])) {
            $codigoLimpio = (int)preg_replace('/\D/', '', (string)$filtros['codigo']);
            if ($codigoLimpio > 0) {
                $sql .= " AND p.idPrestamo = :codigo";
                $parametros[':codigo'] = $codigoLimpio;
            }
        }

        if (!empty($filtros['documento'])) {
            $sql .= " AND a.documento LIKE :documento";
            $parametros[':documento'] = '%' . trim($filtros['documento']) . '%';
        }

        if (!empty($filtros['fechaInicio'])) {
            $sql .= " AND p.fechaPrestamo >= :fechaInicio";
            $parametros[':fechaInicio'] = $filtros['fechaInicio'];
        }

        if (!empty($filtros['fechaFin'])) {
            $sql .= " AND p.fechaPrestamo <= :fechaFin";
            $parametros[':fechaFin'] = $filtros['fechaFin'];
        }

        if (!empty($filtros['estado']) && in_array($filtros['estado'], ['Pendiente', 'Aprobado', 'Rechazado'], true)) {
            $sql .= " AND p.estado = :estado";
            $parametros[':estado'] = $filtros['estado'];
        }

        $sql .= " GROUP BY p.idPrestamo ORDER BY p.idPrestamo DESC";

        $consulta = $this->conexion->prepare($sql);
        $consulta->execute($parametros);
        return $consulta->fetchAll();
    }

    // 2. Guardar nuevo préstamo (idPrestamo es auto_increment en MySQL)
    public function guardar($datos)
    {
        $this->validarDatos($datos);

        $idAsociadoReal = $this->obtenerIdAsociadoPorDocumento($datos['documento']);
        $this->validarCupoYLimites($idAsociadoReal, (float)$datos['valor']);

        $sql = "INSERT INTO prestamos (valorPrestamo, tasaInteres, numeroCuotas, fechaPrestamo, idAsociado, estado)
                VALUES (:valor, :tasa, :cuotas, :fechaPrestamo, :idAsociado, 'Aprobado')";

        $consulta = $this->conexion->prepare($sql);
        return $consulta->execute([
            ':valor'         => $datos['valor'],
            ':tasa'          => $datos['tasa'],
            ':cuotas'        => $datos['cuotas'],
            ':fechaPrestamo' => $datos['fechaPrestamo'],
            ':idAsociado'    => $idAsociadoReal
        ]);
    }

    // 3. Editar préstamo existente
    public function editar($datos)
    {
        $this->validarDatos($datos);

        $idPrestamo = (int)$datos['codigo'];
        $idAsociadoReal = $this->obtenerIdAsociadoPorDocumento($datos['documento']);

        $stmtActual = $this->conexion->prepare(
            "SELECT p.estado, COALESCE(SUM(pc.valorCuota), 0) AS totalPagado
             FROM prestamos p
             LEFT JOIN pagos_cuotas pc ON p.idPrestamo = pc.idPrestamo
             WHERE p.idPrestamo = :id
             GROUP BY p.idPrestamo"
        );
        $stmtActual->execute([':id' => $idPrestamo]);
        $actual = $stmtActual->fetch();

        if (!$actual) {
            throw new Exception("No se encontró el préstamo especificado.");
        }

        if ((float)$datos['valor'] < (float)$actual['totalPagado']) {
            throw new Exception("El valor del préstamo no puede ser menor al total ya abonado ($" . number_format((float)$actual['totalPagado'], 0, ',', '.') . ").");
        }

        if ($actual['estado'] !== 'Rechazado') {
            $this->validarCupoYLimites($idAsociadoReal, (float)$datos['valor'], $idPrestamo);
        }

        $sql = "UPDATE prestamos 
                SET valorPrestamo = :valor,
                    tasaInteres   = :tasa,
                    numeroCuotas  = :cuotas,
                    fechaPrestamo = :fechaPrestamo,
                    idAsociado    = :idAsociado
                WHERE idPrestamo  = :codigo";

        $consulta = $this->conexion->prepare($sql);
        return $consulta->execute([
            ':valor'         => $datos['valor'],
            ':tasa'          => $datos['tasa'],
            ':cuotas'        => $datos['cuotas'],
            ':fechaPrestamo' => $datos['fechaPrestamo'],
            ':idAsociado'    => $idAsociadoReal,
            ':codigo'        => $idPrestamo
        ]);
    }

    // 4. Eliminar préstamo (impide borrar si ya tiene pagos registrados)
    public function eliminar($idPrestamo)
    {
        $stmtPagos = $this->conexion->prepare("SELECT COUNT(*) FROM pagos_cuotas WHERE idPrestamo = :codigo");
        $stmtPagos->execute([':codigo' => $idPrestamo]);
        if ((int)$stmtPagos->fetchColumn() > 0) {
            throw new Exception("No se puede eliminar este préstamo porque ya tiene pagos de cuotas registrados.");
        }

        $sql = "DELETE FROM prestamos WHERE idPrestamo = :codigo";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([':codigo' => $idPrestamo]);
        return $consulta->rowCount() > 0;
    }

    private function obtenerIdAsociadoPorDocumento($documento)
    {
        $sqlBuscar = "SELECT idAsociado FROM asociados WHERE documento = :documento";
        $consultaBuscar = $this->conexion->prepare($sqlBuscar);
        $consultaBuscar->execute([':documento' => $documento]);
        $asociado = $consultaBuscar->fetch();

        if (!$asociado) {
            throw new Exception("El documento del asociado no existe en la base de datos.");
        }

        return (int)$asociado['idAsociado'];
    }

    // Validaciones de negocio (se usan al guardar, editar y solicitar)
    private function validarDatos($datos)
    {
        $valor  = (float)($datos['valor'] ?? 0);
        $tasa   = (float)($datos['tasa'] ?? 0);
        $cuotas = (int)($datos['cuotas'] ?? 0);
        $fecha  = $datos['fechaPrestamo'] ?? '';

        if ($valor < 100000 || $valor > self::CUPO_MAXIMO) {
            throw new Exception("El valor del préstamo debe estar entre $100.000 y $80.000.000.");
        }
        if ($tasa < 0.5 || $tasa > 3) {
            throw new Exception("La tasa de interés debe estar entre 0,5% y 3% mensual.");
        }
        if ((float)($datos['cuotas'] ?? 0) != $cuotas || $cuotas < 1 || $cuotas > 60) {
            throw new Exception("El número de cuotas debe ser un entero entre 1 y 60.");
        }
        if (empty($fecha) || $fecha > date('Y-m-d')) {
            throw new Exception("La fecha del préstamo es obligatoria y no puede ser futura.");
        }
    }

    // Cuenta los préstamos "activos" de un asociado: pendientes, o aprobados con saldo por pagar
    private function contarActivos($idAsociado, $excluirIdPrestamo = null)
    {
        $sql = "SELECT COUNT(*)
                FROM prestamos p
                WHERE p.idAsociado = :idAsociado
                  AND (
                        p.estado = 'Pendiente'
                        OR (p.estado = 'Aprobado'
                            AND p.valorPrestamo > (SELECT COALESCE(SUM(pc.valorCuota), 0)
                                                   FROM pagos_cuotas pc
                                                   WHERE pc.idPrestamo = p.idPrestamo))
                      )";
        $params = [':idAsociado' => $idAsociado];

        if ($excluirIdPrestamo !== null) {
            $sql .= " AND p.idPrestamo != :excluirId";
            $params[':excluirId'] = $excluirIdPrestamo;
        }

        $consulta = $this->conexion->prepare($sql);
        $consulta->execute($params);
        return (int)$consulta->fetchColumn();
    }

    // Suma el saldo pendiente de los préstamos activos (Pendiente + Aprobado con saldo > 0)
    private function calcularDeudaActiva($idAsociado, $excluirIdPrestamo = null)
    {
        $sql = "SELECT COALESCE(SUM(
                    CASE
                        WHEN p.estado = 'Pendiente' THEN p.valorPrestamo
                        WHEN p.estado = 'Aprobado' THEN GREATEST(
                            p.valorPrestamo - (SELECT COALESCE(SUM(pc.valorCuota), 0)
                                               FROM pagos_cuotas pc
                                               WHERE pc.idPrestamo = p.idPrestamo),
                            0
                        )
                        ELSE 0
                    END
                ), 0) AS deudaTotal
                FROM prestamos p
                WHERE p.idAsociado = :idAsociado
                  AND p.estado IN ('Pendiente', 'Aprobado')";

        $params = [':idAsociado' => $idAsociado];

        if ($excluirIdPrestamo !== null) {
            $sql .= " AND p.idPrestamo != :excluirId";
            $params[':excluirId'] = $excluirIdPrestamo;
        }

        $consulta = $this->conexion->prepare($sql);
        $consulta->execute($params);
        return (float)$consulta->fetchColumn();
    }

    // Verifica máximo 3 préstamos a la vez y que juntos no superen $80.000.000
    private function validarCupoYLimites($idAsociado, $nuevoValor, $excluirIdPrestamo = null)
    {
        $activos = $this->contarActivos($idAsociado, $excluirIdPrestamo);
        if ($activos >= self::MAX_PRESTAMOS_ACTIVOS) {
            throw new Exception("El asociado ya tiene 3 préstamos activos o pendientes.");
        }

        $deudaActual = $this->calcularDeudaActiva($idAsociado, $excluirIdPrestamo);
        if (($deudaActual + $nuevoValor) > self::CUPO_MAXIMO) {
            $disponible = max(0, self::CUPO_MAXIMO - $deudaActual);
            throw new Exception(
                "Supera el cupo máximo de $80.000.000 entre préstamos activos. " .
                "Deuda/cupo en uso: $" . number_format($deudaActual, 0, ',', '.') . ". " .
                "Cupo disponible: $" . number_format($disponible, 0, ',', '.') . "."
            );
        }
    }

    // Aprobar o rechazar una solicitud (solo si está Pendiente)
    public function cambiarEstado($idPrestamo, $estado)
    {
        if (!in_array($estado, ['Aprobado', 'Rechazado'], true)) {
            throw new Exception("Estado no válido.");
        }

        $stmtInfo = $this->conexion->prepare("SELECT idAsociado, valorPrestamo, estado FROM prestamos WHERE idPrestamo = :id");
        $stmtInfo->execute([':id' => $idPrestamo]);
        $prestamo = $stmtInfo->fetch();

        if (!$prestamo || $prestamo['estado'] !== 'Pendiente') {
            throw new Exception("Solo se pueden aprobar o rechazar solicitudes en estado Pendiente.");
        }

        if ($estado === 'Aprobado') {
            $this->validarCupoYLimites((int)$prestamo['idAsociado'], (float)$prestamo['valorPrestamo'], (int)$idPrestamo);
        }

        $sql = "UPDATE prestamos SET estado = :estado
                WHERE idPrestamo = :id AND estado = 'Pendiente'";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([':estado' => $estado, ':id' => $idPrestamo]);

        return $consulta->rowCount() > 0;
    }

    // Consulta 12: Valor de las cuotas y fechas pagadas de un préstamo buscado por código
    public function obtenerPagosPorPrestamo($idPrestamo)
    {
        $sqlPrestamo = "SELECT p.idPrestamo, p.valorPrestamo, p.tasaInteres, p.numeroCuotas, p.fechaPrestamo, p.estado,
                               a.documento, CONCAT(a.nombre, ' ', a.apellidos) AS nombreAsociado
                        FROM prestamos p
                        INNER JOIN asociados a ON p.idAsociado = a.idAsociado
                        WHERE p.idPrestamo = :idPrestamo";
        $stmtP = $this->conexion->prepare($sqlPrestamo);
        $stmtP->execute([':idPrestamo' => $idPrestamo]);
        $prestamo = $stmtP->fetch();

        if (!$prestamo) {
            throw new Exception("No se encontró el préstamo #{$idPrestamo}.");
        }

        $sqlPagos = "SELECT idPago, valorCuota, fechaPago
                     FROM pagos_cuotas
                     WHERE idPrestamo = :idPrestamo
                     ORDER BY fechaPago ASC, idPago ASC";
        $stmtPagos = $this->conexion->prepare($sqlPagos);
        $stmtPagos->execute([':idPrestamo' => $idPrestamo]);
        $pagos = $stmtPagos->fetchAll();

        $totalPagado = 0;
        foreach ($pagos as $pago) {
            $totalPagado += (float)$pago['valorCuota'];
        }

        $prestamo['totalPagado'] = $totalPagado;
        $prestamo['saldoRestante'] = max(0, (float)$prestamo['valorPrestamo'] - $totalPagado);

        return [
            'prestamo' => $prestamo,
            'pagos'    => $pagos
        ];
    }

    // Listar las solicitudes y préstamos del asociado conectado (con saldo pagado/pendiente)
    public function obtenerMisSolicitudes($documento, $filtros = [])
    {
        $sql = "SELECT p.idPrestamo,
                       p.valorPrestamo,
                       p.tasaInteres,
                       p.numeroCuotas,
                       p.fechaPrestamo,
                       p.estado,
                       COALESCE(SUM(pc.valorCuota), 0) AS totalPagado,
                       GREATEST(p.valorPrestamo - COALESCE(SUM(pc.valorCuota), 0), 0) AS saldoRestante
                FROM prestamos p
                INNER JOIN asociados a ON p.idAsociado = a.idAsociado
                LEFT JOIN pagos_cuotas pc ON p.idPrestamo = pc.idPrestamo
                WHERE a.documento = :documento";

        $params = [':documento' => $documento];

        if (!empty($filtros['estado']) && in_array($filtros['estado'], ['Pendiente', 'Aprobado', 'Rechazado'], true)) {
            $sql .= " AND p.estado = :estado";
            $params[':estado'] = $filtros['estado'];
        }

        $sql .= " GROUP BY p.idPrestamo ORDER BY p.idPrestamo DESC";

        $consulta = $this->conexion->prepare($sql);
        $consulta->execute($params);
        return $consulta->fetchAll();
    }

    // Resumen de cupo y préstamos activos para el portal del asociado
    public function obtenerResumenAsociado($documento)
    {
        $idAsociado = $this->obtenerIdAsociadoPorDocumento($documento);
        $activos = $this->contarActivos($idAsociado);
        $deudaActiva = $this->calcularDeudaActiva($idAsociado);
        $cupoDisponible = max(0, self::CUPO_MAXIMO - $deudaActiva);

        return [
            'activos'        => $activos,
            'maxPrestamos'   => self::MAX_PRESTAMOS_ACTIVOS,
            'deudaActiva'    => $deudaActiva,
            'cupoDisponible' => $cupoDisponible,
            'cupoMaximo'     => self::CUPO_MAXIMO
        ];
    }

    // Solicitud hecha por el asociado (queda Pendiente hasta que el admin decida)
    public function solicitar($datos, $documento)
    {
        $datos['documento'] = $documento;
        $datos['fechaPrestamo'] = date('Y-m-d');
        $datos['tasa'] = 2;

        $this->validarDatos($datos);

        $idAsociado = $this->obtenerIdAsociadoPorDocumento($documento);
        $this->validarCupoYLimites($idAsociado, (float)$datos['valor']);

        $sql = "INSERT INTO prestamos (valorPrestamo, tasaInteres, numeroCuotas, fechaPrestamo, idAsociado, estado)
                VALUES (:valor, :tasa, :cuotas, :fechaPrestamo, :idAsociado, 'Pendiente')";

        $consulta = $this->conexion->prepare($sql);
        return $consulta->execute([
            ':valor'         => $datos['valor'],
            ':tasa'          => $datos['tasa'],
            ':cuotas'        => $datos['cuotas'],
            ':fechaPrestamo' => $datos['fechaPrestamo'],
            ':idAsociado'    => $idAsociado
        ]);
    }
}
?>
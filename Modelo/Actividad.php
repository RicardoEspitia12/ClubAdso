<?php
require_once __DIR__ . '/../Config/conexion.php';

class Actividad
{
    private $conexion;

    public function __construct()
    {
        $conexionDB = new Conexion();
        $this->conexion = $conexionDB->conectar();
        $this->asegurarEstructura();
    }

    /**
     * Asegura que existan la tabla de participación actividades_asociados
     * y la columna horaInicio en actividades sin romper nada en la base de datos.
     */
    private function asegurarEstructura()
    {
        try {
            $this->conexion->exec("CREATE TABLE IF NOT EXISTS actividades_asociados (
                idActividad INT NOT NULL,
                idAsociado INT NOT NULL,
                fechaInscripcion DATETIME DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (idActividad, idAsociado)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            $columnas = $this->conexion->query("SHOW COLUMNS FROM actividades LIKE 'horaInicio'")->fetchAll();
            if (empty($columnas)) {
                $this->conexion->exec("ALTER TABLE actividades ADD COLUMN horaInicio TIME NULL DEFAULT '08:00:00'");
            }
        } catch (Exception $e) {
            // Continuar silenciosamente si las tablas ya existen o no hay permisos de alter
        }
    }

    /**
     * Obtiene las actividades con filtros opcionales (nombre, municipio, año)
     * y calcula el 50% para el club y 50% para los participantes.
     */
    public function obtenerActividades($documentoUsuario = null, $filtros = [])
    {
        $idAsociadoActual = null;
        if (!empty($documentoUsuario)) {
            $stmtAsoc = $this->conexion->prepare("SELECT idAsociado FROM asociados WHERE documento = :documento");
            $stmtAsoc->execute([':documento' => $documentoUsuario]);
            $asoc = $stmtAsoc->fetch();
            if ($asoc) {
                $idAsociadoActual = (int)$asoc['idAsociado'];
            }
        }

        $sql = "SELECT a.idActividad, 
                       a.nombreActividad, 
                       a.fechaEvento, 
                       COALESCE(a.horaInicio, '08:00:00') AS horaInicio,
                       a.municipio, 
                       COALESCE(a.totalRecaudado, 0) AS totalRecaudado,
                       COUNT(DISTINCT aa.idAsociado) AS totalParticipantes
                FROM actividades a
                LEFT JOIN actividades_asociados aa ON a.idActividad = aa.idActividad
                WHERE 1=1";

        $parametros = [];

        if (!empty($filtros['nombre'])) {
            $sql .= " AND a.nombreActividad LIKE :nombre";
            $parametros[':nombre'] = '%' . trim($filtros['nombre']) . '%';
        }

        if (!empty($filtros['municipio'])) {
            $sql .= " AND a.municipio = :municipio";
            $parametros[':municipio'] = trim($filtros['municipio']);
        }

        if (!empty($filtros['anio'])) {
            $sql .= " AND YEAR(a.fechaEvento) = :anio";
            $parametros[':anio'] = (int)$filtros['anio'];
        }

        $sql .= " GROUP BY a.idActividad ORDER BY a.fechaEvento ASC";

        $consulta = $this->conexion->prepare($sql);
        $consulta->execute($parametros);
        $lista = $consulta->fetchAll();

        $hoy = date('Y-m-d');

        foreach ($lista as &$act) {
            $totalRecaudado = (float)$act['totalRecaudado'];
            $participantes = (int)$act['totalParticipantes'];

            $fondoClub = $totalRecaudado * 0.50;
            $fondoAsociados = $totalRecaudado * 0.50;
            $gananciaPorAsociado = ($participantes > 0) ? ($fondoAsociados / $participantes) : 0;

            $act['fondoClub'] = $fondoClub;
            $act['fondoAsociados'] = $fondoAsociados;
            $act['gananciaPorAsociado'] = round($gananciaPorAsociado, 2);
            $act['esPasada'] = ($act['fechaEvento'] < $hoy);

            $act['inscrito'] = false;
            if ($idAsociadoActual !== null) {
                $verificar = $this->conexion->prepare("SELECT 1 FROM actividades_asociados WHERE idActividad = :idActividad AND idAsociado = :idAsociado");
                $verificar->execute([
                    ':idActividad' => $act['idActividad'],
                    ':idAsociado' => $idAsociadoActual
                ]);
                $act['inscrito'] = (bool)$verificar->fetchColumn();
            }
        }

        return $lista;
    }

    public function guardar($datos)
    {
        $this->validarDatos($datos, false);

        $totalRecaudado = (isset($datos['totalRecaudado']) && $datos['totalRecaudado'] !== '') ? (float)$datos['totalRecaudado'] : 0;
        $horaInicio = !empty($datos['horaInicio']) ? $datos['horaInicio'] : '08:00:00';

        $sql = "INSERT INTO actividades (nombreActividad, fechaEvento, horaInicio, municipio, totalRecaudado) 
                VALUES (:nombre, :fechaEvento, :horaInicio, :municipio, :totalRecaudado)";

        try {
            $consulta = $this->conexion->prepare($sql);
            return $consulta->execute([
                ':nombre' => $datos['nombreActividad'],
                ':fechaEvento' => $datos['fechaEvento'],
                ':horaInicio' => $horaInicio,
                ':municipio' => $datos['municipio'],
                ':totalRecaudado' => $totalRecaudado
            ]);
        } catch (PDOException $e) {
            $sqlSinHora = "INSERT INTO actividades (nombreActividad, fechaEvento, municipio, totalRecaudado) 
                           VALUES (:nombre, :fechaEvento, :municipio, :totalRecaudado)";
            $consulta = $this->conexion->prepare($sqlSinHora);
            return $consulta->execute([
                ':nombre' => $datos['nombreActividad'],
                ':fechaEvento' => $datos['fechaEvento'],
                ':municipio' => $datos['municipio'],
                ':totalRecaudado' => $totalRecaudado
            ]);
        }
    }

    public function editar($datos)
    {
        $this->validarDatos($datos, true);

        $totalRecaudado = (isset($datos['totalRecaudado']) && $datos['totalRecaudado'] !== '') ? (float)$datos['totalRecaudado'] : 0;
        $horaInicio = !empty($datos['horaInicio']) ? $datos['horaInicio'] : '08:00:00';

        try {
            $sql = "UPDATE actividades 
                    SET nombreActividad = :nombre, 
                        fechaEvento = :fechaEvento, 
                        horaInicio = :horaInicio,
                        municipio = :municipio, 
                        totalRecaudado = :totalRecaudado 
                    WHERE idActividad = :idActividad";
            $consulta = $this->conexion->prepare($sql);
            $consulta->execute([
                ':nombre' => $datos['nombreActividad'],
                ':fechaEvento' => $datos['fechaEvento'],
                ':horaInicio' => $horaInicio,
                ':municipio' => $datos['municipio'],
                ':totalRecaudado' => $totalRecaudado,
                ':idActividad' => $datos['idActividad']
            ]);
        } catch (PDOException $e) {
            $sqlSinHora = "UPDATE actividades 
                           SET nombreActividad = :nombre, 
                               fechaEvento = :fechaEvento, 
                               municipio = :municipio, 
                               totalRecaudado = :totalRecaudado 
                           WHERE idActividad = :idActividad";
            $consulta = $this->conexion->prepare($sqlSinHora);
            $consulta->execute([
                ':nombre' => $datos['nombreActividad'],
                ':fechaEvento' => $datos['fechaEvento'],
                ':municipio' => $datos['municipio'],
                ':totalRecaudado' => $totalRecaudado,
                ':idActividad' => $datos['idActividad']
            ]);
        }

        $verificar = $this->conexion->prepare("SELECT 1 FROM actividades WHERE idActividad = :idActividad");
        $verificar->execute([':idActividad' => $datos['idActividad']]);
        return (bool)$verificar->fetchColumn();
    }

    public function eliminar($idActividad)
    {
        $stmtEliminarPart = $this->conexion->prepare("DELETE FROM actividades_asociados WHERE idActividad = :idActividad");
        $stmtEliminarPart->execute([':idActividad' => $idActividad]);

        $sql = "DELETE FROM actividades WHERE idActividad = :idActividad";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([':idActividad' => $idActividad]);
        return $consulta->rowCount() > 0;
    }

    public function inscribirAsociado($idActividad, $documento)
    {
        $stmtAsoc = $this->conexion->prepare("SELECT idAsociado FROM asociados WHERE documento = :documento");
        $stmtAsoc->execute([':documento' => $documento]);
        $asoc = $stmtAsoc->fetch();
        if (!$asoc) {
            throw new Exception("El asociado no se encuentra registrado.");
        }
        $idAsociado = (int)$asoc['idAsociado'];

        $stmtAct = $this->conexion->prepare("SELECT fechaEvento, nombreActividad FROM actividades WHERE idActividad = :idActividad");
        $stmtAct->execute([':idActividad' => $idActividad]);
        $act = $stmtAct->fetch();
        if (!$act) {
            throw new Exception("La actividad seleccionada no existe.");
        }

        if ($act['fechaEvento'] < date('Y-m-d')) {
            throw new Exception("No es posible inscribirse en una actividad que ya finalizó.");
        }

        $sql = "INSERT IGNORE INTO actividades_asociados (idActividad, idAsociado, fechaInscripcion) 
                VALUES (:idActividad, :idAsociado, NOW())";
        $consulta = $this->conexion->prepare($sql);
        return $consulta->execute([
            ':idActividad' => $idActividad,
            ':idAsociado' => $idAsociado
        ]);
    }

    public function cancelarInscripcion($idActividad, $documento)
    {
        $stmtAsoc = $this->conexion->prepare("SELECT idAsociado FROM asociados WHERE documento = :documento");
        $stmtAsoc->execute([':documento' => $documento]);
        $asoc = $stmtAsoc->fetch();
        if (!$asoc) {
            throw new Exception("El asociado no se encuentra registrado.");
        }
        $idAsociado = (int)$asoc['idAsociado'];

        $stmtAct = $this->conexion->prepare("SELECT fechaEvento FROM actividades WHERE idActividad = :idActividad");
        $stmtAct->execute([':idActividad' => $idActividad]);
        $act = $stmtAct->fetch();
        if ($act && $act['fechaEvento'] < date('Y-m-d')) {
            throw new Exception("No es posible cancelar la inscripción de una actividad que ya finalizó.");
        }

        $sql = "DELETE FROM actividades_asociados WHERE idActividad = :idActividad AND idAsociado = :idAsociado";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([
            ':idActividad' => $idActividad,
            ':idAsociado' => $idAsociado
        ]);
        return $consulta->rowCount() > 0;
    }

    // Consulta 14
    public function obtenerParticipantes($idActividad)
    {
        $sql = "SELECT a.documento, a.nombre, a.apellidos, a.telefono, a.email, a.ciudad, aa.fechaInscripcion
                FROM actividades_asociados aa
                INNER JOIN asociados a ON aa.idAsociado = a.idAsociado
                WHERE aa.idActividad = :idActividad
                ORDER BY a.apellidos ASC, a.nombre ASC";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([':idActividad' => $idActividad]);
        return $consulta->fetchAll();
    }

    // Consulta 11
    public function contarActividadesPorAsociado($documento)
    {
        $sql = "SELECT COUNT(*) AS total
                FROM actividades_asociados aa
                INNER JOIN asociados a ON aa.idAsociado = a.idAsociado
                WHERE a.documento = :documento";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([':documento' => $documento]);
        return (int)$consulta->fetchColumn();
    }

    // Consulta 13
    public function obtenerActividadesPorMunicipio($municipio)
    {
        $sql = "SELECT * FROM actividades WHERE municipio = :municipio ORDER BY fechaEvento ASC";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([':municipio' => $municipio]);
        return $consulta->fetchAll();
    }

    // Consulta 9
    public function contarActividadesPorAnio($anio)
    {
        $sql = "SELECT COUNT(*) FROM actividades WHERE YEAR(fechaEvento) = :anio";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([':anio' => $anio]);
        return (int)$consulta->fetchColumn();
    }

    private function validarDatos($datos, $esEdicion = false)
    {
        $nombre = trim($datos['nombreActividad'] ?? '');
        $fecha = $datos['fechaEvento'] ?? '';
        $municipio = trim($datos['municipio'] ?? '');
        $hoy = date('Y-m-d');

        if (empty($nombre) || strlen($nombre) > 100) {
            throw new Exception("El nombre de la actividad es obligatorio y debe tener menos de 100 caracteres.");
        }
        if (empty($fecha)) {
            throw new Exception("La fecha del evento es obligatoria.");
        }
        if (!$esEdicion && $fecha < $hoy) {
            throw new Exception("No se pueden registrar actividades en fechas pasadas. La fecha debe ser hoy o una fecha futura.");
        }
        if (empty($municipio)) {
            throw new Exception("El municipio es obligatorio.");
        }
    }
}
?>
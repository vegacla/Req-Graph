# Especificación — Tienda de autopartes

_Alcance: actual_

## Catálogo `M-CATALOGO`

_modulo · propuesto_

Navegación y búsqueda de repuestos por vehículo.

### Buscar repuesto por marca, modelo y año `T-0001`

_tarea · propuesto_

**Criterios de aceptación**

- Filtros encadenados marca → modelo → año
- Resultados en < 1 s con 50.000 SKUs

### Ficha de producto con compatibilidades `T-0002`

_tarea · propuesto_

### Carga de productos `T-0003`

_modulo · propuesto_

El cliente mantiene su inventario en una planilla; se sube semanalmente.

#### Plantilla Excel descargable con validaciones `T-0014`

_tarea · propuesto_

#### Reporte de errores de la carga `T-0015`

_tarea · propuesto_

## Ventas `M-VENTAS`

_modulo · propuesto_

### Carrito y checkout `M-0001`

_modulo · propuesto_

#### Carrito persistente entre sesiones `T-0004`

_tarea · propuesto_

#### Pago con Webpay `T-0005`

_tarea · aprobado_

**Criterios de aceptación**

- Integración Transbank en ambiente de certificación
- Manejo de pago rechazado
- Reembolso parcial desde el panel

#### Cálculo de despacho por comuna `T-0006`

_tarea · propuesto_

#### Retiro en tienda `T-0013`

_tarea · propuesto_

**Criterios de aceptación**

- Elegir sucursal en el checkout
- Aviso por email cuando el pedido está listo

### Historial de pedidos `T-0010`

_tarea · propuesto_

## Cuentas de usuario `M-CUENTAS`

_modulo · propuesto_

### Registro e inicio de sesión con email `T-0008`

_tarea · propuesto_

### Recuperar contraseña `T-0009`

_tarea · propuesto_

## Administración `M-ADMIN`

_modulo · propuesto_

### Panel de pedidos para bodega `T-0011`

_tarea · propuesto_

### Reporte mensual de ventas `T-0012`

_tarea · propuesto_

### Alertas de stock bajo `T-0016`

_tarea · propuesto · #fase-2_

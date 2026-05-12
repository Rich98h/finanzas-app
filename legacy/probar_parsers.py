from leer_emails import obtener_emails_bancarios
from parsers import parsear_bac, parsear_bcr, parsear_credisiman

def probar_parsers():
    print("Obteniendo emails...\n")
    emails = obtener_emails_bancarios()
    
    for email in emails:
        banco = email['banco']
        datos_crudos = email['datos_crudos']
        
        if banco == 'BAC':
            transaccion = parsear_bac(datos_crudos)
        elif banco == 'BCR':
            transaccion = parsear_bcr(datos_crudos)
        elif banco == 'CrediSiman':
            transaccion = parsear_credisiman(datos_crudos)
        
        if transaccion:
            print(f"--- {banco} ---")
            print(f"  Comercio : {transaccion['comercio']}")
            print(f"  Monto    : {transaccion['moneda']} {transaccion['monto']}")
            print(f"  Fecha    : {transaccion['fecha']}")
            print(f"  Tipo     : {transaccion['tipo']}")
            print(f"  Tarjeta  : {transaccion['tarjeta']}")
            if 'estado' in transaccion:
                print(f"  Estado   : {transaccion['estado']}")
            print()

if __name__ == '__main__':
    probar_parsers()
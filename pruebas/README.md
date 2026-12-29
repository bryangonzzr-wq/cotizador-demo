# Prueba de lectura de fotos

Listas de precios ficticias convertidas en fotos simuladas (limpia, inclinada, con sombra, con reflejo, poca luz y muy cerca). Sirven para comparar versiones del lector. **No reemplazan fotos reales de un teléfono.**

    node papeles_png.js /tmp/fotos      # dibuja las hojas (necesita playwright)
    python3 generar.py /tmp/fotos       # crea las fotos (necesita numpy y pillow)
    node medir.js /tmp/fotos /tmp/r.json        # lee cada foto con la página real y compara
    node medir.js /tmp/fotos /tmp/r.json 'n1_'  # solo algunas

`malSinAviso` es el error grave: un precio equivocado sin ninguna advertencia. Debe quedar en cero.

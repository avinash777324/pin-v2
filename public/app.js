document.addEventListener('DOMContentLoaded', () => {
  const pincodeEl = document.getElementById('pincode');
  const weightEl = document.getElementById('weight');
  const serviceEl = document.getElementById('service');
  const transportRow = document.getElementById('transport-row');
  const transportEl = document.getElementById('transport');
  const btn = document.getElementById('checkBtn');
  const result = document.getElementById('result');
  const resultContent = document.getElementById('result-content');
  const bgimg = document.getElementById('bgimg');

  function showTransportIfNeeded() {
    const service = serviceEl.value;
    const weight = parseFloat(weightEl.value || 0);
    if (service === 'normal' && weight >= 5) transportRow.style.display = 'block';
    else transportRow.style.display = 'none';
  }

  serviceEl.addEventListener('change', showTransportIfNeeded);
  weightEl.addEventListener('input', showTransportIfNeeded);

  btn.addEventListener('click', async () => {
    result.style.display = 'block';
    resultContent.innerHTML = 'Checking...';
    const payload = {
      pincode: pincodeEl.value.trim(),
      weightKg: parseFloat(weightEl.value),
      serviceType: serviceEl.value,
      transportMode: transportEl.value
    };

    try {
      const resp = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await resp.json();
      if (!data.ok) {
        resultContent.innerHTML = `<div class="error">Error: ${data.msg || 'Unknown error'}</div>`;
        return;
      }

      // Build display
      const price = data.price;
      const area = data.areaName || 'N/A';
      const category = data.category;
      const service = data.serviceType;
      const weight = parseFloat(payload.weightKg);

      let html = `<div><div class="small">Area:</div><div><strong>${area}</strong></div></div>`;
      html += `<div style="margin-top:8px;"><span class="success">Total Price: ₹${price}</span> <span class="small" style="margin-left:10px;">(${service})</span></div>`;
      html += `<table class="table"><tr><th>Service Type</th><td>${service}</td></tr>`;
      html += `<tr><th>Category</th><td>${category}</td></tr>`;
      html += `<tr><th>Weight (kg)</th><td>${weight}</td></tr>`;

      // If Normal - show breakdown table and step-by-step
      if (service === 'Normal') {
        const b = data.breakdown || {};
        if (b.baseRate !== undefined) {
          html += `<tr><th>Base Rate</th><td>₹${b.baseRate}</td></tr>`;
          html += `<tr><th>Extra Charge</th><td>₹${b.extra || 0}</td></tr>`;
          html += `<tr><th>Total</th><td>₹${data.price}</td></tr></table>`;
          // step explanation for <5kg vs >=5kg
          if (b.perKg !== undefined) {
            // >=5kg case
            html += `<div class="calc-step">Calculation: Charged at ₹${b.perKg} per kg. Charged weight = ${b.chargedKg} kg (rounded up). Total = ₹${b.chargedKg} × ₹${b.perKg} = ₹${data.price} </div>`;
          } else {
            // <5kg case
            if (b.addlUnits !== undefined) {
              html += `<div class="calc-step">Calculation: First 500g = ₹${b.baseRate}. Additional ${b.addlUnits*500} g = ${b.addlUnits} × ₹${b.addlRate} = ₹${b.extra}. Total = ₹${data.price}</div>`;
            } else {
              html += `<div class="calc-step">Calculation: Charged as per weight band. Total = ₹${data.price}</div>`;
            }
          }
        } else if (b.perKg !== undefined) {
          html += `</table>`;
          html += `<div class="calc-step">Calculation: Charged at ₹${b.perKg} per kg. Charged weight = ${b.chargedKg} kg (rounded up). Total = ₹${data.price} </div>`;
        } else {
          html += `</table>`;
          html += `<div class="calc-step">Calculation: Total = ₹${data.price}</div>`;
        }
      } else {
        // Urgent - simple display, no step-by-step required
        html += `</table>`;
        html += `<div class="small">Urgent service price (calculated from urgent rates)</div>`;
      }

      resultContent.innerHTML = html;
      // ensure bg image visible but subtle - it's already in DOM
    } catch (e) {
      resultContent.innerHTML = `<div class="error">Network error: ${e.message}</div>`;
    }
  });
});

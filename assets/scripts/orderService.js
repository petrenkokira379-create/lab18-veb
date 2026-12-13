function runCopyExperiment() {
  const originalOrder = {
    id: 'ORD-100',
    createdAt: new Date(),
    customer: {
      name: 'Олена',
      address: { city: 'Київ' }
    },
    extraNote: undefined
  };

  const shallowCopy = { ...originalOrder };
  shallowCopy.customer.address.city = 'Львів';

  console.log('Оригінал після зміни shallowCopy:', originalOrder.customer.address.city);

  originalOrder.customer.address.city = 'Київ';

  const jsonCopy = JSON.parse(JSON.stringify(originalOrder));
  console.log('JSON createdAt instanceof Date:', jsonCopy.createdAt instanceof Date);
  console.log('JSON has extraNote:', Object.hasOwn(jsonCopy, 'extraNote'));

  const deepCopy = structuredClone(originalOrder);
  deepCopy.customer.address.city = 'Одеса';

  console.log('Оригінал після зміни deepCopy:', originalOrder.customer.address.city);
  console.log('deepCopy createdAt instanceof Date:', deepCopy.createdAt instanceof Date);
  console.log('deepCopy has extraNote:', Object.hasOwn(deepCopy, 'extraNote'));

  return { originalOrder, shallowCopy, jsonCopy, deepCopy };
}

function toSnakeCase(str) {
  return str.replace(/([A-Z])/g, '_$1').toLowerCase();
}

function convertKeysToSnakeCase(data) {
  if (Array.isArray(data)) {
    return data.map((item) => convertKeysToSnakeCase(item));
  }

  if (data !== null && typeof data === 'object' && !(data instanceof Date)) {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [
        toSnakeCase(key),
        convertKeysToSnakeCase(value)
      ])
    );
  }

  return data;
}

function toCamelCase(str) {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

function convertKeysToCamelCase(data) {
  if (Array.isArray(data)) {
    return data.map((item) => convertKeysToCamelCase(item));
  }

  if (data !== null && typeof data === 'object' && !(data instanceof Date)) {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [
        toCamelCase(key),
        convertKeysToCamelCase(value)
      ])
    );
  }

  return data;
}

function deepFreeze(targetObject) {
  if (targetObject === null || typeof targetObject !== 'object') {
    return targetObject;
  }

  const propNames = Object.getOwnPropertyNames(targetObject);

  for (const name of propNames) {
    const value = targetObject[name];
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  }

  return Object.freeze(targetObject);
}

function sanitizeProductForCart(product) {
  const { description, rating, ...cartSnapshot } = product;
  return {
    ...cartSnapshot,
    quantity: 1
  };
}

function diffObjects(prevObj = {}, nextObj = {}) {
  const changedEntries = Object.entries(nextObj).filter(([key, nextValue]) => {
    if (!Object.hasOwn(prevObj, key)) {
      return true;
    }
    return prevObj[key] !== nextValue;
  });

  return Object.fromEntries(changedEntries);
}

class OrderProcessingService {
  constructor({
    apiEndpoint = 'https://api.techshop.ua/v1/orders',
    allowedPaymentMethods = ['card_online', 'cash_on_delivery', 'apple_pay'],
    currency = 'UAH'
  } = {}) {
    this.apiEndpoint = apiEndpoint;
    this.currency = currency;
    this.allowedPaymentMethods = Object.freeze([...allowedPaymentMethods]);
  }

  buildOrderDTO(rawFormData, rawCartItems) {
    const safeCart = structuredClone(rawCartItems);

    if (!Array.isArray(safeCart) || safeCart.length === 0) {
      throw new Error('Неможливо оформити порожнє замовлення!');
    }

    const {
      client_name: rawName = '',
      client_phone: rawPhone = '',
      client_email: rawEmail = '',
      delivery_city: rawCity = '',
      delivery_branch: rawBranch = '',
      payment_type: rawPayment = 'card_online',
      order_comment: rawComment = '',
      promo_code: rawPromo = ''
    } = rawFormData || {};

    const cleanCustomer = {
      fullName: rawName.trim(),
      phone: rawPhone.replace(/[^\d+]/g, '').trim(),
      email: rawEmail.trim().toLowerCase()
    };

    if (!cleanCustomer.fullName || cleanCustomer.phone.length < 10) {
      throw new Error('Перевірте коректність імені та номера телефону!');
    }

    if (!rawCity.trim()) {
      throw new Error('Вкажіть місто доставки!');
    }

    const paymentMethod = this.allowedPaymentMethods.includes(rawPayment)
      ? rawPayment
      : 'card_online';

    const cleanItems = safeCart.map(({ id, quantity = 1, price }) => {
      const parsedQty = Number.parseInt(quantity, 10);
      const parsedPrice = Number.parseFloat(price);

      if (Number.isNaN(parsedQty) || parsedQty <= 0) {
        throw new Error(`Некоректна кількість товару з ID ${id}`);
      }

      if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
        throw new Error(`Некоректна ціна товару з ID ${id}`);
      }

      return {
        productId: id,
        quantity: parsedQty,
        clientUnitCost: Number(parsedPrice.toFixed(2))
      };
    });

    const parsedBranch = Number.parseInt(rawBranch, 10);
    const rawDelivery = {
      city: rawCity.trim(),
      branchId: Number.isInteger(parsedBranch) && parsedBranch > 0 ? parsedBranch : null
    };

    const cleanDelivery = Object.fromEntries(
      Object.entries(rawDelivery).filter(([_, value]) => value !== null)
    );

    const clientOrderObject = {
      customer: cleanCustomer,
      delivery: cleanDelivery,
      paymentMethod,
      comment: rawComment.trim() || null,
      promoCode: rawPromo.trim() ? rawPromo.trim().toUpperCase() : null,
      items: cleanItems,
      currency: this.currency,
      clientTimestamp: new Date().toISOString()
    };

    const sanitizedOrder = Object.fromEntries(
      Object.entries(clientOrderObject).filter(([_, value]) => value !== null)
    );

    const serverPayloadDTO = convertKeysToSnakeCase(sanitizedOrder);

    return deepFreeze(serverPayloadDTO);
  }

  prepareRequestPayload(orderDTO) {
    return {
      url: this.apiEndpoint,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'Accept': 'application/json'
      },
      body: JSON.stringify(orderDTO)
    };
  }

  parseServerResponse(rawJsonResponse) {
    const orderId = rawJsonResponse?.data?.order_id ?? 'UNKNOWN';
    const status = rawJsonResponse?.status ?? 500;
    const isSuccess = rawJsonResponse?.success === true;

    if (!rawJsonResponse || !isSuccess || Object.hasOwn(rawJsonResponse, 'error')) {
      const errorMessage =
        rawJsonResponse?.error?.message ?? 'Помилка обробки замовлення сервером';
      return {
        success: false,
        status,
        error: errorMessage
      };
    }

    const clientData = rawJsonResponse.data
      ? convertKeysToCamelCase(rawJsonResponse.data)
      : {};

    return {
      success: true,
      orderId,
      status,
      data: clientData,
      confirmationMessage: `Дякуємо! Ваше замовлення #${orderId} успішно сформовано.`
    };
  }
}